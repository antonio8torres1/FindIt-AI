begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select no_plan();

insert into auth.users (id, email) values
  ('00000000-0000-4000-8000-000000000001', 'test-a@example.invalid'),
  ('00000000-0000-4000-8000-000000000002', 'test-b@example.invalid'),
  ('00000000-0000-4000-8000-000000000003', 'test-c@example.invalid');

create function pg_temp.fixture_report(p_id uuid, p_type public.report_type, p_overrides jsonb default '{}')
returns jsonb language sql as $$
  select jsonb_build_object(
    'id', p_id, 'type', p_type, 'category', 'electronics',
    'title', 'Auriculares Bluetooth negros', 'description', 'Auriculares grandes de diadema con estuche',
    'colors', jsonb_build_array('Negro'), 'brand', 'Example', 'eventDate', '2020-01-01',
    'zoneLabel', 'Biblioteca', 'photoConsent', false, 'privateVerification', 'Marca interior ficticia',
    'approximateLocation', jsonb_build_object('lat', 13.70156, 'lng', -89.20468)
  ) || p_overrides;
$$;

create function pg_temp.fixture_vector()
returns extensions.vector language sql as $$
  select ('[1,' || repeat('0,', 1534) || '0]')::extensions.vector;
$$;

create temporary table fixture_runs (id uuid primary key, actor uuid, claim jsonb);

select (public.create_report('00000000-0000-4000-8000-000000000001',
  pg_temp.fixture_report('10000000-0000-4000-8000-000000000001', 'lost'), null)).id;
select (public.create_report('00000000-0000-4000-8000-000000000002',
  pg_temp.fixture_report('10000000-0000-4000-8000-000000000002', 'found'), null)).id;
select (public.create_report('00000000-0000-4000-8000-000000000001',
  pg_temp.fixture_report('10000000-0000-4000-8000-000000000003', 'found'), null)).id;
select (public.create_report('00000000-0000-4000-8000-000000000003',
  pg_temp.fixture_report('10000000-0000-4000-8000-000000000004', 'found', '{"eventDate":"2020-03-01"}'), null)).id;
select (public.create_report('00000000-0000-4000-8000-000000000003',
  pg_temp.fixture_report('10000000-0000-4000-8000-000000000005', 'found', '{"category":"keys"}'), null)).id;
select (public.create_report('00000000-0000-4000-8000-000000000003',
  pg_temp.fixture_report('10000000-0000-4000-8000-000000000006', 'found',
    '{"approximateLocation":{"lat":14.5,"lng":-89.2}}'), null)).id;
select (public.create_report('00000000-0000-4000-8000-000000000003',
  pg_temp.fixture_report('10000000-0000-4000-8000-000000000007', 'found'), null)).id;

select is(
  (select zone_lat::numeric from public.reports where id = '10000000-0000-4000-8000-000000000001'),
  13.70::numeric, 'coordinates are rounded before persistence'
);

select throws_ok($statement$
  select public.claim_analysis('00000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000001')
$statement$, 'PT404', 'REPORT_NOT_FOUND', 'another user cannot claim the report');

insert into fixture_runs (id, actor, claim)
select id, owner_id, public.claim_analysis(owner_id, id) from public.reports
where id between '10000000-0000-4000-8000-000000000001' and '10000000-0000-4000-8000-000000000007';

select is(
  public.claim_analysis('00000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001'),
  '{"status":"processing"}'::jsonb, 'a second worker receives no active lease token'
);

-- Ready distractors cover owner, date, category, distance and embedding mode.
select public.finish_analysis_and_match(
  id, (claim->>'revision')::integer, (claim->>'token')::uuid, '{}',
  pg_temp.fixture_vector(),
  case when id = '10000000-0000-4000-8000-000000000007' then 'text-embedding-3-small' else 'demo-hash-v1' end,
  case when id = '10000000-0000-4000-8000-000000000007' then 'live' else 'demo' end
)
from fixture_runs where id > '10000000-0000-4000-8000-000000000002';

select is(
  (select public.finish_analysis_and_match(id, 1, (claim->>'token')::uuid, '{}',
    pg_temp.fixture_vector(), 'demo-hash-v1', 'demo')
    from fixture_runs where id = '10000000-0000-4000-8000-000000000001'),
  0, 'ineligible reports do not produce matches'
);

select is(
  (select public.finish_analysis_and_match(id, 1, (claim->>'token')::uuid, '{}',
    pg_temp.fixture_vector(), 'demo-hash-v1', 'demo')
    from fixture_runs where id = '10000000-0000-4000-8000-000000000002'),
  1, 'the opposite report creates one genuine vector candidate'
);

create temporary table pair_fixture as select id from public.matches;
select is((select count(*) from public.notifications where type = 'match_suggested'), 2::bigint,
  'both participants have exactly one suggestion');
select is((select score from public.matches), 1.0::numeric, 'equal vectors, colors, date and zone score one');
select is((select jsonb_array_length(reasons) from public.matches), 3, 'match includes three factual reasons');
select is(
  public.claim_analysis('00000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000002')->>'status',
  'ready', 'repeat processing returns ready without a new match'
);

select is(
  (public.decide_match('00000000-0000-4000-8000-000000000001', (select id from pair_fixture), 'accepted')).status::text,
  'suggested', 'first acceptance keeps the match suggested'
);
select is((select count(*) from public.conversations), 0::bigint, 'chat is unavailable before mutual acceptance');

select throws_ok($statement$
  select public.decide_match('00000000-0000-4000-8000-000000000003', (select id from pair_fixture), 'accepted')
$statement$, 'PT404', 'MATCH_NOT_FOUND', 'a third account cannot decide');
select is(
  (public.decide_match('00000000-0000-4000-8000-000000000002', (select id from pair_fixture), 'accepted')).status::text,
  'connected', 'mutual acceptance creates a connection'
);
select is(
  (public.decide_match('00000000-0000-4000-8000-000000000002', (select id from pair_fixture), 'accepted')).status::text,
  'connected', 'acceptance is idempotent'
);
select is((select count(*) from public.conversations), 1::bigint, 'exactly one conversation exists');

select throws_ok($statement$
  select public.archive_report('00000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001')
$statement$, 'PT409', 'REPORT_STATE_CONFLICT', 'an open conversation prevents archival');

create temporary table chat_fixture as select id from public.conversations;
create temporary table message_fixture as select (
  public.send_message('00000000-0000-4000-8000-000000000001', (select id from chat_fixture),
    '20000000-0000-4000-8000-000000000001', '¿Lo entregamos en recepción?')
).id as id;
select is(
  (public.send_message('00000000-0000-4000-8000-000000000001', (select id from chat_fixture),
    '20000000-0000-4000-8000-000000000001', '¿Lo entregamos en recepción?')).id,
  (select id from message_fixture), 'retrying the same message returns the stored row'
);
select throws_ok($statement$
  select public.send_message('00000000-0000-4000-8000-000000000001', (select id from chat_fixture),
    '20000000-0000-4000-8000-000000000001', 'Otro texto')
$statement$, 'PT409', 'MESSAGE_ID_CONFLICT', 'message keys cannot be reused with different text');

select is(
  (select entity_id from public.notifications where type = 'message'), (select id from chat_fixture),
  'message notifications reference the conversation'
);

set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-4000-8000-000000000003';
select is((select count(*) from public.reports), 4::bigint, 'RLS returns only the third account reports');
select is((select count(*) from public.conversations), 0::bigint, 'RLS hides the chat from the third account');
select is((select count(*) from public.messages), 0::bigint, 'RLS hides messages from the third account');
select is((select count(*) from public.notifications), 0::bigint, 'RLS hides notifications from the third account');
select ok(not has_table_privilege(current_user, 'public.report_analysis', 'select'), 'analysis is privileged');
select ok(not has_table_privilege(current_user, 'public.matches', 'select'), 'raw match rows are privileged');
select ok(not has_table_privilege(current_user, 'public.reports', 'update'), 'browser report updates are prohibited');
select ok(not has_function_privilege(current_user, 'public.decide_match(uuid,uuid,public.decision)', 'execute'),
  'match mutations cannot be invoked by browser credentials');
set local request.jwt.claim.sub = '00000000-0000-4000-8000-000000000002';
select is((select count(*) from public.messages), 1::bigint, 'RLS permits the counterpart to access messages');
reset role;
select ok(not has_table_privilege('anon', 'public.reports', 'select'), 'anon has no report access');
select is((select public from storage.buckets where id = 'report-images'), false, 'the report image bucket is private');

select is(
  (public.confirm_recovery('00000000-0000-4000-8000-000000000001', (select id from pair_fixture))).status::text,
  'connected', 'first confirmation does not resolve the match'
);
select is((select count(*) from public.reports where status = 'recovered'), 0::bigint, 'first confirmation recovers neither report');

select is(
  (public.confirm_recovery('00000000-0000-4000-8000-000000000002', (select id from pair_fixture))).status::text,
  'resolved', 'both confirmations resolve the match'
);
select is((select count(*) from public.reports where status = 'recovered'), 2::bigint, 'both reports become recovered');
select ok((select closed_at is not null from public.conversations), 'recovery closes the chat');
select throws_ok($statement$
  select public.send_message('00000000-0000-4000-8000-000000000001', (select id from chat_fixture),
    '20000000-0000-4000-8000-000000000002', 'Un mensaje nuevo')
$statement$, 'PT409', 'CONVERSATION_CLOSED', 'a closed chat rejects new messages');
select is(
  (public.send_message('00000000-0000-4000-8000-000000000001', (select id from chat_fixture),
    '20000000-0000-4000-8000-000000000001', '¿Lo entregamos en recepción?')).id,
  (select id from message_fixture), 'a closed chat allows a safe retry of a stored message'
);
select is((select count(*) from public.notifications where type = 'recovered'), 2::bigint,
  'recovery alerts each participant once');

select (public.create_report('00000000-0000-4000-8000-000000000001',
  pg_temp.fixture_report('10000000-0000-4000-8000-000000000008', 'lost'), null)).id;
insert into fixture_runs values (
  '10000000-0000-4000-8000-000000000008', '00000000-0000-4000-8000-000000000001',
  public.claim_analysis('00000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000008')
);
select is(
  (public.edit_report('00000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000008', 1,
    pg_temp.fixture_report('10000000-0000-4000-8000-000000000008', 'lost', '{"brand":"Edited"}'), null)).revision,
  2, 'editing increments the revision'
);
select throws_ok($statement$
  select public.finish_analysis_and_match(id, 1, (claim->>'token')::uuid, '{}', pg_temp.fixture_vector(), 'demo-hash-v1', 'demo')
  from fixture_runs where id = '10000000-0000-4000-8000-000000000008'
$statement$, 'PT409', 'ANALYSIS_STALE', 'a superseded worker cannot finish a new revision');

select * from finish();
rollback;
