create function public.notify_findit(p_user_id uuid, p_type public.notification_type, p_entity_id uuid, p_dedupe_id uuid)
returns void language sql set search_path = '' as $$
  insert into public.notifications (user_id, type, entity_id, dedupe_key)
  values (p_user_id, p_type, p_entity_id, p_type::text || ':' || p_dedupe_id::text)
  on conflict (user_id, dedupe_key) do nothing;
$$;

create function public.claim_analysis(p_actor_id uuid, p_report_id uuid)
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_report public.reports;
  v_analysis public.report_analysis;
begin
  select * into v_report from public.reports
  where id = p_report_id and owner_id = p_actor_id and status = 'active' for update;
  if not found then
    raise sqlstate 'PT404' using message = 'REPORT_NOT_FOUND';
  end if;

  select * into strict v_analysis from public.report_analysis where report_id = p_report_id for update;
  if v_analysis.status = 'ready' then
    return jsonb_build_object('status', 'ready', 'degradedVision',
      coalesce(v_analysis.attributes->>'vision_status' = 'degraded', false));
  end if;
  if v_analysis.status = 'processing' and v_analysis.lease_expires_at > clock_timestamp() then
    return jsonb_build_object('status', 'processing');
  end if;
  if v_analysis.attempt_count >= 3 then
    update public.report_analysis
    set status = 'failed', error_code = 'ATTEMPTS_EXHAUSTED', processing_token = null,
      lease_expires_at = null, updated_at = clock_timestamp()
    where report_id = p_report_id;
    return jsonb_build_object('status', 'failed', 'error_code', 'ATTEMPTS_EXHAUSTED');
  end if;

  perform public.consume_rate_limit(p_actor_id, 'analysis_attempt', 5, 600);
  update public.report_analysis
  set status = 'processing', attempt_count = attempt_count + 1, processing_token = gen_random_uuid(),
    lease_expires_at = clock_timestamp() + interval '120 seconds', error_code = null, updated_at = clock_timestamp()
  where report_id = p_report_id returning * into v_analysis;

  return jsonb_build_object(
    'status', v_analysis.status, 'token', v_analysis.processing_token, 'revision', v_analysis.report_revision,
    'title', v_report.title, 'description', v_report.description, 'category', v_report.category,
    'colors', v_report.colors, 'brand', v_report.brand,
    'photo_path', case when v_report.photo_consent then v_report.photo_path end
  );
end;
$$;

create function public.fail_analysis(p_report_id uuid, p_revision integer, p_token uuid, p_error_code text)
returns boolean language plpgsql set search_path = '' as $$
begin
  update public.report_analysis a set
    status = 'failed', error_code = p_error_code, processing_token = null, lease_expires_at = null,
    updated_at = clock_timestamp()
  where a.report_id = p_report_id and a.report_revision = p_revision and a.processing_token = p_token
    and a.status = 'processing' and a.lease_expires_at > clock_timestamp()
    and exists (select 1 from public.reports r where r.id = p_report_id and r.status = 'active' and r.revision = p_revision);

  return found;
end;
$$;

create function public.finish_analysis_and_match(
  p_report_id uuid, p_revision integer, p_token uuid, p_attributes jsonb,
  p_embedding extensions.vector, p_model text, p_mode text
)
returns integer language plpgsql set search_path = '' as $$
declare
  v_report public.reports;
  v_match public.matches;
  v_matches integer := 0;
begin
  if p_embedding is null or extensions.vector_dims(p_embedding) <> 1536 or extensions.vector_norm(p_embedding) <= 0
    or p_attributes is null or jsonb_typeof(p_attributes) <> 'object'
    or p_mode is null or not (
      (p_mode = 'live' and p_model = 'text-embedding-3-small')
      or (p_mode = 'demo' and p_model = 'demo-hash-v1')
    )
    or p_model is null then
    raise sqlstate 'PT400' using message = 'INVALID_EMBEDDING';
  end if;

  perform public.lock_findit_workflow();

  select * into v_report from public.reports where id = p_report_id and status = 'active' and revision = p_revision for update;
  if not found then
    raise sqlstate 'PT409' using message = 'ANALYSIS_STALE';
  end if;

  update public.report_analysis a set status = 'ready', attributes = p_attributes,
    embedding = p_embedding, embedding_model = p_model, embedding_mode = p_mode,
    processing_token = null, lease_expires_at = null, error_code = null, updated_at = clock_timestamp()
  where a.report_id = p_report_id and a.report_revision = p_revision and a.processing_token = p_token
    and a.status = 'processing' and a.lease_expires_at > clock_timestamp();
  if not found then
    raise sqlstate 'PT409' using message = 'ANALYSIS_STALE';
  end if;

  for v_match in
    with eligible as (
      select
        r.id as candidate_id,
        case when r.type = 'lost' then r.id else v_report.id end as lost_id,
        case when r.type = 'found' then r.id else v_report.id end as found_id,
        case when r.type = 'lost' then r.owner_id else v_report.owner_id end as lost_owner,
        case when r.type = 'found' then r.owner_id else v_report.owner_id end as found_owner,
        case when r.type = 'lost' then r.revision else v_report.revision end as lost_revision,
        case when r.type = 'found' then r.revision else v_report.revision end as found_revision,
        greatest(0.0, least(1.0, 1 - (a.embedding operator(extensions.<=>) p_embedding))) as semantic,
        extensions.st_distance(r.zone_location, v_report.zone_location) / 15000.0 as distance_fraction,
        lower(r.zone_label) = lower(v_report.zone_label) as same_zone,
        abs(r.event_date - v_report.event_date) as day_distance,
        cardinality(r.colors) > 0 and cardinality(v_report.colors) > 0 as comparable_colors,
        array(select unnest(r.colors) intersect select unnest(v_report.colors) order by 1) as shared_colors,
        array(select unnest(r.colors) union select unnest(v_report.colors)) as union_colors,
        r.brand is not null and v_report.brand is not null as comparable_brands,
        coalesce(lower(r.brand) = lower(v_report.brand), false) as same_brand
      from public.reports r
      join public.report_analysis a on a.report_id = r.id and a.report_revision = r.revision
      where r.status = 'active' and r.type <> v_report.type and r.owner_id <> v_report.owner_id
        and a.status = 'ready' and a.embedding_model = p_model and a.embedding_mode = p_mode
        and (r.category = v_report.category or 'other' in (r.category, v_report.category))
        and (case when r.type = 'found' then r.event_date - v_report.event_date
          else v_report.event_date - r.event_date end) between -1 and 30
        and (r.zone_location is null or v_report.zone_location is null
          or extensions.st_dwithin(r.zone_location, v_report.zone_location, 15000))
    ), components as (
      select e.*,
        case when distance_fraction is not null then greatest(0.0, 1 - distance_fraction)
          when same_zone then 0.5 else 0.25 end as geo,
        greatest(0.0, 1 - day_distance / 30.0) as recency,
        coalesce(
          ((case when comparable_colors then cardinality(shared_colors)::float8 / cardinality(union_colors) else 0 end)
            + same_brand::integer) / nullif(comparable_colors::integer + comparable_brands::integer, 0),
          0.5
        ) as attributes
      from eligible e
      where e.semantic >= 0.55
    ), ranked as (
      select c.*, 0.65 * semantic + 0.15 * geo + 0.10 * recency + 0.10 * attributes as score
      from components c
    )
    insert into public.matches (
      lost_report_id, found_report_id, lost_owner_id, found_owner_id, lost_revision, found_revision,
      score, score_components, reasons
    )
    select c.lost_id, c.found_id, c.lost_owner, c.found_owner, c.lost_revision, c.found_revision,
      c.score, jsonb_build_object('semantic', c.semantic, 'geo', c.geo, 'recency', c.recency, 'attributes', c.attributes),
      to_jsonb(array[
        'Descripciones similares',
        case
          when cardinality(c.shared_colors) > 0 then 'Color en común: ' || c.shared_colors[1]
          when c.same_brand then 'Ambos reportes indican la misma marca'
          else 'Fechas compatibles'
        end,
        case when c.distance_fraction is not null then 'Zonas aproximadamente cercanas'
          when c.same_zone then 'Misma zona declarada, distancia sin comprobar'
          else 'Distancia sin comprobar'
        end
      ])
    from ranked c
    where c.score >= 0.65 and not exists (
      select 1 from public.matches m where m.lost_report_id = c.lost_id and m.found_report_id = c.found_id
        and m.lost_revision = c.lost_revision and m.found_revision = c.found_revision
    )
    order by c.score desc, c.candidate_id
    limit 5
    on conflict (lost_report_id, found_report_id, lost_revision, found_revision) do nothing
    returning *
  loop
    perform public.notify_findit(v_match.lost_owner_id, 'match_suggested', v_match.id, v_match.id);
    perform public.notify_findit(v_match.found_owner_id, 'match_suggested', v_match.id, v_match.id);
    v_matches := v_matches + 1;
  end loop;

  return v_matches;
end;
$$;

revoke execute on function
  public.notify_findit(uuid, public.notification_type, uuid, uuid), public.claim_analysis(uuid, uuid),
  public.fail_analysis(uuid, integer, uuid, text),
  public.finish_analysis_and_match(uuid, integer, uuid, jsonb, extensions.vector, text, text)
  from public, anon, authenticated;
grant execute on function
  public.notify_findit(uuid, public.notification_type, uuid, uuid), public.claim_analysis(uuid, uuid),
  public.fail_analysis(uuid, integer, uuid, text),
  public.finish_analysis_and_match(uuid, integer, uuid, jsonb, extensions.vector, text, text)
  to service_role;
