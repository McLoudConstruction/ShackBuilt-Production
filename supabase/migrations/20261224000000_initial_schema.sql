-- Shack Built job app: starting database. Safe to run on a database that already has it.
-- Never edit this file for later changes; add a new file in supabase/migrations instead.
create table if not exists members (
  email text primary key check (email = lower(email)),
  name text not null default '',
  role text not null default 'member' check (role in ('admin','member'))
);

create or replace function is_member() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from auth.users u join public.members m on m.email = lower(u.email)
    where u.id = auth.uid() and u.email_confirmed_at is not null)
$$;
create or replace function is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from auth.users u join public.members m on m.email = lower(u.email)
    where u.id = auth.uid() and u.email_confirmed_at is not null and m.role = 'admin')
$$;

create table if not exists jobs (
  id uuid primary key default gen_random_uuid(),
  name text not null default '',
  client text not null default '',
  address text not null default '',
  pm text not null default '',
  status text not null default 'active' check (status in ('upcoming','active','complete')),
  target_date date,
  info text not null default '',
  blockers text not null default '',
  created_at timestamptz not null default now()
);

-- kind 'weekly' = meeting task, 'check' = checklist item. job_id null = general checklist.
create table if not exists tasks (
  id uuid primary key default gen_random_uuid(),
  job_id uuid references jobs(id) on delete cascade,
  kind text not null check (kind in ('weekly','check')),
  title text not null,
  note text not null default '',
  assignee text not null default '',
  internal text not null default '',
  done_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists meetings (
  id uuid primary key default gen_random_uuid(),
  meeting_date date not null unique,
  lead text not null default '',
  attendees text not null default '',
  notes text not null default '',
  job_notes jsonb not null default '{}',
  closed_at timestamptz,
  snapshot jsonb
);

-- Merges one job's note so two people typing on different jobs don't overwrite each other.
create or replace function set_job_note(meeting uuid, job uuid, note text) returns void
language sql security invoker set search_path = '' as $$
  update public.meetings set job_notes = job_notes || jsonb_build_object(job::text, note) where id = meeting
$$;

-- kickoffs and handover meetings
create table if not exists events (
  id uuid primary key default gen_random_uuid(),
  meeting_id uuid not null references meetings(id) on delete cascade,
  section text not null check (section in ('kick','meet')),
  job text not null default '',
  pm text not null default '',
  event_date date,
  details text not null default '',
  notes text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists photos (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references jobs(id) on delete cascade,
  path text not null unique,
  caption text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists tasks_job_id_idx on tasks (job_id);
create index if not exists photos_job_id_idx on photos (job_id);
create index if not exists events_meeting_id_idx on events (meeting_id);

alter table members enable row level security;
do $guard$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'members' and policyname = 'members_read') then
    create policy members_read on members for select to authenticated using (is_member());
  end if;
end $guard$;
do $guard$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'members' and policyname = 'members_admin') then
    create policy members_admin on members for all to authenticated using (is_admin()) with check (is_admin());
  end if;
end $guard$;

do $$ declare t text; begin
  foreach t in array array['jobs','tasks','meetings','events','photos'] loop
    execute format('alter table %I enable row level security', t);
    if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = t and policyname = t||'_members') then
      execute format('create policy %I on %I for all to authenticated using (is_member()) with check (is_member())', t||'_members', t);
    end if;
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table %I', t);
    end if;
  end loop;
end $$;

-- New Supabase projects may not grant table access automatically; row policies above still apply.
grant select, insert, update, delete on members, jobs, tasks, meetings, events, photos to authenticated;
grant execute on function set_job_note(uuid, uuid, text) to authenticated;

-- used by the add-member server function
grant select, insert on members to service_role;

revoke execute on function is_member(), is_admin() from public, anon;
grant execute on function is_member(), is_admin() to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('job-photos','job-photos', false, 10485760, array['image/jpeg'])
on conflict (id) do nothing;
do $guard$ begin
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'job_photos_members') then
    create policy job_photos_members on storage.objects for all to authenticated
  using (bucket_id = 'job-photos' and public.is_member())
  with check (bucket_id = 'job-photos' and public.is_member());
  end if;
end $guard$;
