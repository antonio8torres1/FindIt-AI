create function public.participating_match(p_actor_id uuid, p_match_id uuid)
returns public.matches language plpgsql set search_path = '' as $$
declare
  v_match public.matches;
begin
  select * into v_match from public.matches
  where id = p_match_id and p_actor_id in (lost_owner_id, found_owner_id)
  for update;
  if not found then
    raise sqlstate 'PT404' using message = 'MATCH_NOT_FOUND';
  end if;
  return v_match;
end;
$$;

create function public.decide_match(p_actor_id uuid, p_match_id uuid, p_decision public.decision)
returns public.matches language plpgsql set search_path = '' as $$
declare
  v_match public.matches;
  v_mine public.decision;
  v_other public.decision;
begin
  if p_decision is null or p_decision not in ('accepted', 'rejected') then
    raise sqlstate 'PT400' using message = 'INVALID_DECISION';
  end if;

  perform public.lock_findit_workflow();
  v_match := public.participating_match(p_actor_id, p_match_id);
  if p_actor_id = v_match.lost_owner_id then
    v_mine := v_match.lost_decision;
    v_other := v_match.found_decision;
  else
    v_mine := v_match.found_decision;
    v_other := v_match.lost_decision;
  end if;

  if v_mine = p_decision then
    return v_match;
  end if;
  if v_match.status <> 'suggested' then
    raise sqlstate 'PT409' using message = 'MATCH_STATE_CONFLICT';
  end if;

  perform public.consume_rate_limit(p_actor_id, 'match_action', 30, 60);
  if p_decision = 'accepted' and v_other = 'accepted' and exists (
    select 1 from public.matches m
    where m.status = 'connected' and m.id <> v_match.id and (
      m.lost_report_id = v_match.lost_report_id or m.found_report_id = v_match.found_report_id
    )
  ) then
    raise sqlstate 'PT409' using message = 'REPORT_ALREADY_COORDINATING';
  end if;

  update public.matches set
    lost_decision = case when p_actor_id = lost_owner_id then p_decision else lost_decision end,
    found_decision = case when p_actor_id = found_owner_id then p_decision else found_decision end,
    status = case when p_decision = 'rejected' then 'dismissed'::public.match_status
      when v_other = 'accepted' then 'connected'::public.match_status
      else 'suggested'::public.match_status end,
    updated_at = clock_timestamp()
  where id = v_match.id returning * into v_match;

  if v_match.status = 'connected' then
    insert into public.conversations (match_id, lost_owner_id, found_owner_id)
    values (v_match.id, v_match.lost_owner_id, v_match.found_owner_id);
    perform public.notify_findit(v_match.lost_owner_id, 'match_connected', v_match.id, v_match.id);
    perform public.notify_findit(v_match.found_owner_id, 'match_connected', v_match.id, v_match.id);
  end if;
  return v_match;
end;
$$;

create function public.cancel_match(p_actor_id uuid, p_match_id uuid)
returns public.matches language plpgsql set search_path = '' as $$
declare
  v_match public.matches;
begin
  perform public.lock_findit_workflow();
  v_match := public.participating_match(p_actor_id, p_match_id);
  if v_match.status = 'expired' then
    return v_match;
  end if;
  if v_match.status <> 'connected' then
    raise sqlstate 'PT409' using message = 'MATCH_STATE_CONFLICT';
  end if;

  perform public.consume_rate_limit(p_actor_id, 'match_action', 30, 60);
  update public.matches set status = 'expired', updated_at = clock_timestamp()
  where id = v_match.id returning * into v_match;
  update public.conversations set closed_at = clock_timestamp()
  where match_id = v_match.id and closed_at is null;
  return v_match;
end;
$$;

create function public.confirm_recovery(p_actor_id uuid, p_match_id uuid)
returns public.matches language plpgsql set search_path = '' as $$
declare
  v_match public.matches;
  v_other uuid;
  v_confirmed boolean;
begin
  perform public.lock_findit_workflow();
  v_match := public.participating_match(p_actor_id, p_match_id);
  if v_match.status = 'resolved' then
    return v_match;
  end if;
  if v_match.status <> 'connected' then
    raise sqlstate 'PT409' using message = 'MATCH_STATE_CONFLICT';
  end if;

  if p_actor_id = v_match.lost_owner_id then
    v_other := v_match.found_owner_id;
    v_confirmed := v_match.lost_confirmed_at is not null;
  else
    v_other := v_match.lost_owner_id;
    v_confirmed := v_match.found_confirmed_at is not null;
  end if;
  if v_confirmed then
    return v_match;
  end if;

  perform public.consume_rate_limit(p_actor_id, 'match_action', 30, 60);
  update public.matches set
    lost_confirmed_at = case when p_actor_id = lost_owner_id then clock_timestamp() else lost_confirmed_at end,
    found_confirmed_at = case when p_actor_id = found_owner_id then clock_timestamp() else found_confirmed_at end,
    updated_at = clock_timestamp()
  where id = v_match.id returning * into v_match;

  if v_match.lost_confirmed_at is null or v_match.found_confirmed_at is null then
    perform public.notify_findit(v_other, 'recovery_requested', v_match.id, v_match.id);
    return v_match;
  end if;

  perform id from public.reports where id in (v_match.lost_report_id, v_match.found_report_id)
  order by id for update;
  if (select count(*) from public.reports
    where id in (v_match.lost_report_id, v_match.found_report_id) and status = 'active') <> 2 then
    raise sqlstate 'PT409' using message = 'REPORT_STATE_CONFLICT';
  end if;

  update public.reports set status = 'recovered', updated_at = clock_timestamp()
  where id in (v_match.lost_report_id, v_match.found_report_id);
  update public.matches set status = 'resolved', updated_at = clock_timestamp()
  where id = v_match.id returning * into v_match;

  with expired as (
    update public.matches m set status = 'expired', updated_at = clock_timestamp()
    where m.id <> v_match.id and m.status in ('suggested', 'connected') and (
      m.lost_report_id = v_match.lost_report_id or m.found_report_id = v_match.found_report_id
    )
    returning id
  )
  update public.conversations set closed_at = clock_timestamp()
  where closed_at is null and (match_id = v_match.id or match_id in (select id from expired));

  perform public.notify_findit(v_match.lost_owner_id, 'recovered', v_match.id, v_match.id);
  perform public.notify_findit(v_match.found_owner_id, 'recovered', v_match.id, v_match.id);
  return v_match;
end;
$$;

create function public.send_message(p_actor_id uuid, p_conversation_id uuid, p_client_message_id uuid, p_body text)
returns public.messages language plpgsql set search_path = '' as $$
declare
  v_chat public.conversations;
  v_message public.messages;
  v_body text := btrim(p_body);
  v_recipient uuid;
begin
  if v_body is null or char_length(v_body) not between 1 and 1000 or p_client_message_id is null then
    raise sqlstate 'PT400' using message = 'INVALID_MESSAGE';
  end if;

  perform public.lock_findit_workflow();
  select * into v_chat from public.conversations
  where id = p_conversation_id and p_actor_id in (lost_owner_id, found_owner_id) for update;
  if not found then
    raise sqlstate 'PT404' using message = 'CONVERSATION_NOT_FOUND';
  end if;

  select * into v_message from public.messages
  where sender_id = p_actor_id and client_message_id = p_client_message_id;
  if found then
    if v_message.conversation_id <> p_conversation_id or v_message.body <> v_body then
      raise sqlstate 'PT409' using message = 'MESSAGE_ID_CONFLICT';
    end if;
    return v_message;
  end if;
  if v_chat.closed_at is not null then
    raise sqlstate 'PT409' using message = 'CONVERSATION_CLOSED';
  end if;

  perform public.consume_rate_limit(p_actor_id, 'message_send', 30, 60);
  insert into public.messages (conversation_id, sender_id, client_message_id, body)
  values (p_conversation_id, p_actor_id, p_client_message_id, v_body) returning * into v_message;

  v_recipient := case when p_actor_id = v_chat.lost_owner_id then v_chat.found_owner_id else v_chat.lost_owner_id end;
  perform public.notify_findit(v_recipient, 'message', v_chat.id, v_message.id);
  return v_message;
end;
$$;

revoke execute on function
  public.participating_match(uuid, uuid), public.decide_match(uuid, uuid, public.decision),
  public.cancel_match(uuid, uuid), public.confirm_recovery(uuid, uuid),
  public.send_message(uuid, uuid, uuid, text) from public, anon, authenticated;
grant execute on function
  public.participating_match(uuid, uuid), public.decide_match(uuid, uuid, public.decision),
  public.cancel_match(uuid, uuid), public.confirm_recovery(uuid, uuid),
  public.send_message(uuid, uuid, uuid, text) to service_role;
