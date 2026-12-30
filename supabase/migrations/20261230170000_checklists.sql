-- Checklists, general (no job) or on a job: private to the author until shared with the team. Plus remembered subcontractor names.
create table checklists (
  id uuid primary key default gen_random_uuid(),
  job_id uuid references jobs(id) on delete cascade, -- null = a general list, shown on the dashboard
  kind text not null default 'punch', -- the kinds offered are listed in src/logic.ts
  title text not null,
  shared boolean not null default false,
  created_by text not null default my_email(),
  created_at timestamptz not null default now()
);
create table checklist_items (
  id uuid primary key default gen_random_uuid(),
  list_id uuid not null references checklists(id) on delete cascade,
  title text not null default '',
  note text not null default '',
  assigned_to text references members(email) on update cascade on delete set null,
  subcontractor text not null default '',
  due_date date,
  done_at timestamptz,
  created_at timestamptz not null default now()
);
create table checklist_photos (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references checklist_items(id) on delete cascade,
  path text not null unique,
  after boolean not null default false,
  created_at timestamptz not null default now()
);
create index on checklists (job_id);
create index on checklist_items (list_id);
create index on checklist_photos (item_id);

-- A list keeps its author and job, whoever edits it.
create function keep_checklist_author() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.created_by := old.created_by;
  new.job_id := old.job_id;
  return new;
end $$;
create trigger checklists_keep before update on checklists for each row execute function keep_checklist_author();

-- A private list is its author's alone, admins included. Items and photos follow their list.
alter table checklists enable row level security;
create policy checklists_read on checklists for select to authenticated
  using (is_member() and (shared or created_by = my_email()));
create policy checklists_add on checklists for insert to authenticated
  with check (is_member() and created_by = my_email());
-- Teammates may rename a shared list, but the check stops anyone except the author unsharing it.
create policy checklists_change on checklists for update to authenticated
  using (is_member() and (shared or created_by = my_email()))
  with check (is_member() and (shared or created_by = my_email()));
create policy checklists_remove on checklists for delete to authenticated
  using (is_member() and (created_by = my_email() or (shared and is_admin())));

alter table checklist_items enable row level security;
create policy checklist_items_visible on checklist_items for all to authenticated
  using (is_member() and exists (select 1 from checklists l where l.id = list_id))
  with check (is_member() and exists (select 1 from checklists l where l.id = list_id));
alter table checklist_photos enable row level security;
create policy checklist_photos_visible on checklist_photos for all to authenticated
  using (is_member() and exists (select 1 from checklist_items i where i.id = item_id))
  with check (is_member() and exists (select 1 from checklist_items i where i.id = item_id));

grant select, insert, update, delete on checklists, checklist_items, checklist_photos to authenticated;

-- Their own bucket: everyone on the team can read job-photos, which would expose private lists.
-- Files are stored as <item id>/<name>.jpg.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('checklist-photos','checklist-photos', false, 10485760, array['image/jpeg'])
on conflict (id) do nothing;
create policy checklist_files on storage.objects for all to authenticated
  using (bucket_id = 'checklist-photos' and public.is_member()
    and exists (select 1 from public.checklist_items i where i.id::text = split_part(name, '/', 1)))
  with check (bucket_id = 'checklist-photos' and public.is_member()
    and exists (select 1 from public.checklist_items i where i.id::text = split_part(name, '/', 1)));

-- Subcontractor names typed anywhere are remembered and suggested next time.
create table subcontractors (
  name text primary key check (name = btrim(name) and name <> ''),
  created_at timestamptz not null default now()
);
create unique index subcontractors_name_idx on subcontractors (lower(name));
alter table subcontractors enable row level security;
create policy subcontractors_read on subcontractors for select to authenticated using (is_member());
grant select on subcontractors to authenticated;

create function remember_subcontractor() returns trigger
language plpgsql security definer set search_path = '' as $$
declare typed text;
begin
  typed := btrim(case tg_table_name when 'tasks' then to_jsonb(new)->>'assignee' else to_jsonb(new)->>'subcontractor' end);
  if typed <> '' then insert into public.subcontractors (name) values (typed) on conflict do nothing; end if;
  return null;
end $$;
revoke execute on function remember_subcontractor() from public, anon, authenticated;
create trigger checklist_items_subcontractor after insert or update of subcontractor on checklist_items
  for each row execute function remember_subcontractor();
create trigger tasks_subcontractor after insert or update of assignee on tasks
  for each row execute function remember_subcontractor();

-- Names already typed on tasks. The old field also held PMs, so team members are left out.
insert into subcontractors (name)
select distinct btrim(assignee) from tasks where btrim(assignee) <> '' and match_member(btrim(assignee)) is null
on conflict do nothing;

alter publication supabase_realtime add table checklists, checklist_items, checklist_photos, subcontractors;
