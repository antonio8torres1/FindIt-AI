-- One transaction lock serializes report revisions, match finalization and coordination.
-- It is always acquired before row locks. Provider calls happen outside the database.
create function public.lock_findit_workflow()
returns void language sql set search_path = '' as $$
  select pg_advisory_xact_lock(301459, 1);
$$;

create function public.consume_rate_limit(p_actor_id uuid, p_action text, p_limit integer, p_window_seconds integer)
returns void language plpgsql set search_path = '' as $$
declare
  v_start timestamptz;
  v_count integer;
begin
  if p_limit is null or p_limit <= 0 or p_window_seconds is null or p_window_seconds <= 0 then
    raise sqlstate 'PT400' using message = 'INVALID_RATE_LIMIT';
  end if;

  v_start := to_timestamp(floor(extract(epoch from clock_timestamp()) / p_window_seconds) * p_window_seconds);
  delete from public.rate_limits
  where user_id = p_actor_id and action = p_action and window_start < v_start - interval '1 day';

  insert into public.rate_limits (user_id, action, window_start, count)
  values (p_actor_id, p_action, v_start, 1)
  on conflict (user_id, action, window_start) do update set count = public.rate_limits.count + 1
  returning count into v_count;
  if v_count > p_limit then
    raise sqlstate 'PT429' using message = 'RATE_LIMITED';
  end if;
end;
$$;

create function public.report_draft(p_payload jsonb, p_photo_path text)
returns public.reports language plpgsql set search_path = '' as $$
declare
  v_draft public.reports;
  v_lat numeric;
  v_lng numeric;
begin
  v_draft.type := (p_payload->>'type')::public.report_type;
  v_draft.category := (p_payload->>'category')::public.category;
  v_draft.title := btrim(p_payload->>'title');
  v_draft.description := btrim(p_payload->>'description');
  v_draft.colors := array(select distinct lower(btrim(color)) from jsonb_array_elements_text(p_payload->'colors') as color
    where char_length(btrim(color)) between 1 and 40 order by lower(btrim(color)));
  v_draft.brand := nullif(btrim(p_payload->>'brand'), '');
  v_draft.event_date := (p_payload->>'eventDate')::date;
  v_draft.zone_label := btrim(p_payload->>'zoneLabel');
  v_draft.private_verification := nullif(btrim(p_payload->>'privateVerification'), '');
  v_draft.photo_path := p_photo_path;
  v_draft.photo_consent := coalesce((p_payload->>'photoConsent')::boolean, false);

  if v_draft.event_date > (clock_timestamp() at time zone 'America/El_Salvador')::date then
    raise sqlstate 'PT400' using message = 'FUTURE_EVENT_DATE';
  end if;

  if p_payload->>'approximateLocation' is not null then
    v_lat := (p_payload#>>'{approximateLocation,lat}')::numeric;
    v_lng := (p_payload#>>'{approximateLocation,lng}')::numeric;
    if v_lat is null or v_lat not between -90 and 90 or v_lng is null or v_lng not between -180 and 180 then
      raise sqlstate 'PT400' using message = 'INVALID_APPROXIMATE_LOCATION';
    end if;
    v_draft.zone_location := extensions.st_setsrid(
      extensions.st_makepoint(round(v_lng, 2)::float8, round(v_lat, 2)::float8), 4326
    )::extensions.geography;
  end if;

  return v_draft;
end;
$$;

create function public.create_report(p_actor_id uuid, p_payload jsonb, p_photo_path text)
returns public.reports language plpgsql set search_path = '' as $$
declare
  v_draft public.reports;
  v_report public.reports;
begin
  perform public.consume_rate_limit(p_actor_id, 'report_create', 10, 3600);
  v_draft := public.report_draft(p_payload, p_photo_path);

  insert into public.reports (
    id, owner_id, type, category, title, description, colors, brand, event_date,
    zone_label, zone_location, private_verification, photo_path, photo_consent
  ) values (
    coalesce((p_payload->>'id')::uuid, gen_random_uuid()), p_actor_id, v_draft.type, v_draft.category,
    v_draft.title, v_draft.description, v_draft.colors, v_draft.brand, v_draft.event_date,
    v_draft.zone_label, v_draft.zone_location, v_draft.private_verification, v_draft.photo_path, v_draft.photo_consent
  )
  returning * into v_report;

  insert into public.report_analysis (report_id, report_revision) values (v_report.id, v_report.revision);
  return v_report;
end;
$$;

create function public.edit_report(
  p_actor_id uuid, p_report_id uuid, p_expected_revision integer, p_payload jsonb, p_photo_path text
)
returns public.reports language plpgsql set search_path = '' as $$
declare
  v_draft public.reports;
  v_report public.reports;
begin
  perform public.lock_findit_workflow();

  select * into v_report from public.reports where id = p_report_id and owner_id = p_actor_id for update;
  if not found then
    raise sqlstate 'PT404' using message = 'REPORT_NOT_FOUND';
  end if;
  if v_report.status <> 'active' or v_report.revision is distinct from p_expected_revision or exists (
    select 1 from public.matches where status = 'connected' and p_report_id in (lost_report_id, found_report_id)
  ) then
    raise sqlstate 'PT409' using message = 'REPORT_STATE_CONFLICT';
  end if;

  v_draft := public.report_draft(p_payload, p_photo_path);
  update public.reports set
    type = v_draft.type, category = v_draft.category, title = v_draft.title,
    description = v_draft.description, colors = v_draft.colors, brand = v_draft.brand,
    event_date = v_draft.event_date, zone_label = v_draft.zone_label, zone_location = v_draft.zone_location,
    private_verification = v_draft.private_verification, photo_path = v_draft.photo_path,
    photo_consent = v_draft.photo_consent, revision = revision + 1, updated_at = clock_timestamp()
  where id = p_report_id returning * into v_report;

  update public.matches set status = 'expired', updated_at = clock_timestamp()
  where status = 'suggested' and p_report_id in (lost_report_id, found_report_id);

  update public.report_analysis set
    report_revision = v_report.revision, status = 'pending', attributes = '{}', embedding = null,
    embedding_model = null, embedding_mode = null, attempt_count = 0, processing_token = null,
    lease_expires_at = null, error_code = null, updated_at = clock_timestamp()
  where report_id = p_report_id;

  return v_report;
end;
$$;

create function public.archive_report(p_actor_id uuid, p_report_id uuid)
returns public.reports language plpgsql set search_path = '' as $$
declare
  v_report public.reports;
begin
  perform public.lock_findit_workflow();

  select * into v_report from public.reports where id = p_report_id and owner_id = p_actor_id for update;
  if not found then
    raise sqlstate 'PT404' using message = 'REPORT_NOT_FOUND';
  end if;
  if v_report.status = 'archived' then
    return v_report;
  end if;
  if v_report.status <> 'active' or exists (
    select 1 from public.matches where status = 'connected' and p_report_id in (lost_report_id, found_report_id)
  ) then
    raise sqlstate 'PT409' using message = 'REPORT_STATE_CONFLICT';
  end if;

  update public.reports set status = 'archived', updated_at = clock_timestamp()
  where id = p_report_id returning * into v_report;
  update public.matches set status = 'expired', updated_at = clock_timestamp()
  where status = 'suggested' and p_report_id in (lost_report_id, found_report_id);

  return v_report;
end;
$$;

revoke execute on function
  public.lock_findit_workflow(), public.consume_rate_limit(uuid, text, integer, integer),
  public.report_draft(jsonb, text), public.create_report(uuid, jsonb, text),
  public.edit_report(uuid, uuid, integer, jsonb, text), public.archive_report(uuid, uuid)
  from public, anon, authenticated;
grant execute on function
  public.lock_findit_workflow(), public.consume_rate_limit(uuid, text, integer, integer),
  public.report_draft(jsonb, text), public.create_report(uuid, jsonb, text),
  public.edit_report(uuid, uuid, integer, jsonb, text), public.archive_report(uuid, uuid)
  to service_role;
