create schema if not exists extensions;
create extension if not exists vector with schema extensions;
create extension if not exists postgis with schema extensions;

create type public.report_type as enum ('lost', 'found');
create type public.report_status as enum ('active', 'recovered', 'archived');
create type public.processing_status as enum ('pending', 'processing', 'ready', 'failed');
create type public.category as enum ('electronics', 'keys', 'bags', 'wallets', 'clothing', 'accessories', 'documents', 'other');
create type public.match_status as enum ('suggested', 'connected', 'dismissed', 'resolved', 'expired');
create type public.decision as enum ('pending', 'accepted', 'rejected');
create type public.notification_type as enum ('match_suggested', 'match_connected', 'message', 'recovery_requested', 'recovered');

create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  display_name text not null default 'Miembro' check (char_length(btrim(display_name)) between 2 and 60),
  created_at timestamptz not null default now()
);

create table public.reports (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users on delete cascade,
  type public.report_type not null,
  status public.report_status not null default 'active',
  category public.category not null,
  title text not null check (char_length(btrim(title)) between 3 and 80),
  description text not null check (char_length(btrim(description)) between 10 and 1000),
  search_document tsvector generated always as (to_tsvector('pg_catalog.simple'::regconfig, title || ' ' || description)) stored,
  colors text[] not null default '{}' check (cardinality(colors) <= 5 and array_position(colors, null) is null),
  brand text check (char_length(brand) <= 80),
  event_date date not null check (isfinite(event_date)),
  zone_label text not null check (char_length(btrim(zone_label)) between 2 and 80),
  zone_location extensions.geography(Point,4326),
  zone_lat double precision generated always as (extensions.st_y(zone_location::extensions.geometry)) stored,
  zone_lng double precision generated always as (extensions.st_x(zone_location::extensions.geometry)) stored,
  private_verification text check (char_length(private_verification) <= 500),
  photo_path text unique,
  photo_consent boolean not null default false,
  revision integer not null default 1 check (revision > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (photo_consent = (photo_path is not null)),
  check (category <> 'documents' or (
    not photo_consent and cardinality(colors) = 0 and brand is null and private_verification is null
    and ((type = 'lost' and title = 'Documento perdido' and description = 'Se reporta la pérdida de un documento.')
      or (type = 'found' and title = 'Documento encontrado' and description = 'Se reporta el hallazgo de un documento.'))
  )),
  check (photo_path is null or photo_path ~ ('^' || owner_id || '/' || id || '/[0-9a-f-]{36}\.webp$'))
);

create table public.report_analysis (
  report_id uuid primary key references public.reports on delete cascade,
  report_revision integer not null check (report_revision > 0),
  status public.processing_status not null default 'pending',
  attributes jsonb not null default '{}' check (jsonb_typeof(attributes) = 'object'),
  embedding extensions.vector(1536),
  embedding_model text,
  embedding_mode text check (embedding_mode in ('live', 'demo')),
  attempt_count integer not null default 0 check (attempt_count between 0 and 3),
  processing_token uuid,
  lease_expires_at timestamptz,
  error_code text check (char_length(error_code) <= 64),
  updated_at timestamptz not null default now(),
  check ((status = 'processing') = (processing_token is not null)),
  check ((status = 'processing') = (lease_expires_at is not null)),
  check ((status = 'ready') = (embedding is not null)),
  check ((status = 'ready') = (embedding_model is not null)),
  check ((status = 'ready') = (embedding_mode is not null))
);

create table public.matches (
  id uuid primary key default gen_random_uuid(),
  lost_report_id uuid not null references public.reports on delete cascade,
  found_report_id uuid not null references public.reports on delete cascade,
  lost_owner_id uuid not null references auth.users on delete cascade,
  found_owner_id uuid not null references auth.users on delete cascade,
  lost_revision integer not null check (lost_revision > 0),
  found_revision integer not null check (found_revision > 0),
  score numeric(5,4) not null check (score between 0 and 1),
  score_components jsonb not null check (jsonb_typeof(score_components) = 'object'),
  reasons jsonb not null check (jsonb_typeof(reasons) = 'array'),
  status public.match_status not null default 'suggested',
  lost_decision public.decision not null default 'pending',
  found_decision public.decision not null default 'pending',
  lost_confirmed_at timestamptz,
  found_confirmed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (lost_report_id, found_report_id, lost_revision, found_revision),
  check (lost_report_id <> found_report_id and lost_owner_id <> found_owner_id),
  check (status not in ('connected', 'resolved') or (lost_decision = 'accepted' and found_decision = 'accepted')),
  check (status <> 'resolved' or (lost_confirmed_at is not null and found_confirmed_at is not null))
);

create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null unique references public.matches on delete cascade,
  lost_owner_id uuid not null references auth.users on delete cascade,
  found_owner_id uuid not null references auth.users on delete cascade,
  created_at timestamptz not null default now(),
  closed_at timestamptz,
  check (lost_owner_id <> found_owner_id),
  check (closed_at is null or closed_at >= created_at)
);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations on delete cascade,
  sender_id uuid not null references auth.users on delete cascade,
  client_message_id uuid not null,
  body text not null check (char_length(btrim(body)) between 1 and 1000),
  created_at timestamptz not null default now(),
  unique (sender_id, client_message_id)
);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  type public.notification_type not null,
  entity_id uuid not null,
  match_entity_id uuid generated always as (case when type <> 'message' then entity_id end) stored
    references public.matches on delete cascade,
  conversation_entity_id uuid generated always as (case when type = 'message' then entity_id end) stored
    references public.conversations on delete cascade,
  dedupe_key text not null,
  created_at timestamptz not null default now(),
  read_at timestamptz,
  unique (user_id, dedupe_key)
);

create table public.abuse_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references auth.users on delete cascade,
  target_report_id uuid references public.reports on delete cascade,
  target_conversation_id uuid references public.conversations on delete cascade,
  reason text not null check (char_length(btrim(reason)) between 5 and 500),
  created_at timestamptz not null default now(),
  check (num_nonnulls(target_report_id, target_conversation_id) = 1)
);

create table public.rate_limits (
  user_id uuid not null references auth.users on delete cascade,
  action text not null,
  window_start timestamptz not null,
  count integer not null check (count > 0),
  primary key (user_id, action, window_start)
);

create index reports_geo_idx on public.reports using gist (zone_location);
create index reports_search_idx on public.reports using gin (search_document) where status = 'active';
create index reports_filter_idx on public.reports (type, status, category, event_date);
create index reports_feed_idx on public.reports (created_at desc, id desc) where status = 'active';
create index reports_owner_idx on public.reports (owner_id, created_at desc, id desc);
create index matches_found_report_idx on public.matches (found_report_id);
create index matches_lost_owner_idx on public.matches (lost_owner_id, created_at desc, id desc);
create index matches_found_owner_idx on public.matches (found_owner_id, created_at desc, id desc);
create unique index matches_one_open_lost_idx on public.matches (lost_report_id) where status = 'connected';
create unique index matches_one_open_found_idx on public.matches (found_report_id) where status = 'connected';
create index conversations_lost_owner_idx on public.conversations (lost_owner_id);
create index conversations_found_owner_idx on public.conversations (found_owner_id);
create index notifications_user_idx on public.notifications (user_id, created_at desc, id desc);
create index notifications_match_idx on public.notifications (match_entity_id) where match_entity_id is not null;
create index notifications_conversation_idx on public.notifications (conversation_entity_id) where conversation_entity_id is not null;
create index messages_conversation_idx on public.messages (conversation_id, created_at desc, id desc);
create index abuse_reports_reporter_idx on public.abuse_reports (reporter_id);
create index abuse_reports_report_idx on public.abuse_reports (target_report_id);
create index abuse_reports_conversation_idx on public.abuse_reports (target_conversation_id);
