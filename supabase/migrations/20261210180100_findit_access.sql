alter table public.profiles enable row level security;
alter table public.reports enable row level security;
alter table public.report_analysis enable row level security;
alter table public.matches enable row level security;
alter table public.conversations enable row level security;
alter table public.messages enable row level security;
alter table public.notifications enable row level security;
alter table public.abuse_reports enable row level security;
alter table public.rate_limits enable row level security;

revoke all on table public.profiles, public.reports, public.report_analysis, public.matches,
  public.conversations, public.messages, public.notifications, public.abuse_reports, public.rate_limits
  from public, anon, authenticated;
grant select on table public.profiles, public.reports, public.conversations,
  public.messages, public.notifications to authenticated;
grant select, insert, update, delete on table public.profiles, public.reports, public.report_analysis,
  public.matches, public.conversations, public.messages, public.notifications,
  public.abuse_reports, public.rate_limits to service_role;

create policy profiles_read_own on public.profiles for select to authenticated
  using (id = (select auth.uid()));
create policy reports_read_own on public.reports for select to authenticated
  using (owner_id = (select auth.uid()));
create policy conversations_read_member on public.conversations for select to authenticated
  using ((select auth.uid()) in (lost_owner_id, found_owner_id));
create policy messages_read_member on public.messages for select to authenticated
  using (exists (select 1 from public.conversations c where c.id = conversation_id
    and (select auth.uid()) in (c.lost_owner_id, c.found_owner_id)));
create policy notifications_read_own on public.notifications for select to authenticated
  using (user_id = (select auth.uid()));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('report-images', 'report-images', false, 5242880, array['image/webp'])
on conflict (id) do update
set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create policy report_images_server_only on storage.objects as restrictive for all to anon, authenticated
  using (bucket_id <> 'report-images') with check (bucket_id <> 'report-images');

alter publication supabase_realtime add table public.notifications, public.messages;
