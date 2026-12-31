-- One item list. Tasks, meeting line items, general tasks and checklist items are all rows in `tasks`.
-- Nothing is thrown away: the old rows are copied to tasks_before_items, and the checklist tables stay as they were.
begin;

-- Backup of every task as it was. No grants and no policies, so the app can't read or change it.
create table tasks_before_items as table tasks;
alter table tasks_before_items enable row level security;
revoke all on tasks_before_items from anon, authenticated;

alter table tasks add column list_title text not null default ''; -- heading an item came in under
alter table tasks add column private_to text;                    -- set = only that person can see it
alter table tasks drop constraint tasks_todo_has_job;            -- an item with no job is a Shop item

create table item_photos (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references tasks(id) on delete cascade,
  path text not null unique,
  after boolean not null default false,
  created_at timestamptz not null default now()
);
create index on item_photos (item_id);

-- Move the data with triggers off: no notifications, and the original author is kept.
alter table tasks disable trigger user;

update tasks set kind = 'todo' where kind <> 'todo';

-- Same ids, so photo files and notifications still point at the right thing.
insert into tasks (id, job_id, kind, title, note, assignee, assigned_to, scheduled_date, done_at, created_at, created_by, list_title, private_to)
select i.id, l.job_id, 'todo', i.title, i.note, i.subcontractor, i.assigned_to, i.due_date, i.done_at, i.created_at,
  l.created_by, l.title, case when l.shared then null else l.created_by end
from checklist_items i join checklists l on l.id = i.list_id;

alter table tasks enable trigger user;

insert into item_photos (id, item_id, path, after, created_at)
select id, item_id, path, after, created_at from checklist_photos;

-- The old checklist tables are now read-only. A phone still on the old screen gets an error instead of losing work.
revoke insert, update, delete on checklists, checklist_items, checklist_photos from authenticated;

-- Everyone on the team adds and changes items. guard_todos limited that to admins.
drop trigger tasks_guard_todos on tasks;
drop function guard_todos();

-- Whatever an app version sends, there is one kind of item. Nobody can hide a shared item by making it private.
create function one_item_kind() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.kind := 'todo';
  if tg_op = 'UPDATE' and pg_trigger_depth() = 1 and new.private_to is not null
     and new.private_to is distinct from old.private_to then
    new.private_to := old.private_to;
  end if;
  return new;
end $$;
create trigger tasks_one_kind before insert or update on tasks
  for each row execute function one_item_kind();

drop policy tasks_members on tasks;
create policy tasks_members on tasks for all to authenticated
  using (is_member() and (private_to is null or private_to = my_email()))
  with check (is_member() and (private_to is null or private_to = my_email()));

create or replace function follow_member_email() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    update public.tasks set also_assigned = array_remove(also_assigned, old.email) where old.email = any (also_assigned);
  elsif new.email <> old.email then
    update public.tasks set also_assigned = array_replace(also_assigned, old.email, new.email) where old.email = any (also_assigned);
    update public.tasks set private_to = new.email where private_to = old.email;
  end if;
  return null;
end $$;

-- Only admins delete. (Your own private items are yours to delete.)
create policy tasks_delete_admin on tasks as restrictive for delete to authenticated
  using (is_admin() or private_to = my_email());
create policy jobs_delete_admin on jobs as restrictive for delete to authenticated using (is_admin());
create policy photos_delete_admin on photos as restrictive for delete to authenticated using (is_admin());
create policy events_delete_admin on events as restrictive for delete to authenticated using (is_admin());
create policy meetings_delete_admin on meetings as restrictive for delete to authenticated using (is_admin());
create policy job_forms_delete_admin on job_forms as restrictive for delete to authenticated using (is_admin());

-- Photos follow their item: whoever can see the item can see and add them.
alter table item_photos enable row level security;
create policy item_photos_visible on item_photos for all to authenticated
  using (is_member() and exists (select 1 from tasks t where t.id = item_id))
  with check (is_member() and exists (select 1 from tasks t where t.id = item_id));
create policy item_photos_delete_admin on item_photos as restrictive for delete to authenticated
  using (is_admin() or exists (select 1 from tasks t where t.id = item_id and t.private_to = my_email()));
grant select, insert, update, delete on item_photos to authenticated;

drop policy checklist_files on storage.objects;
create policy checklist_files on storage.objects for all to authenticated
  using (bucket_id = 'checklist-photos' and public.is_member()
    and exists (select 1 from public.tasks t where t.id::text = split_part(name, '/', 1)))
  with check (bucket_id = 'checklist-photos' and public.is_member()
    and exists (select 1 from public.tasks t where t.id::text = split_part(name, '/', 1)));
create policy photo_files_delete_admin on storage.objects as restrictive for delete to authenticated
  using (bucket_id not in ('job-photos', 'checklist-photos') or public.is_admin()
    or exists (select 1 from public.tasks t where t.id::text = split_part(name, '/', 1) and t.private_to = public.my_email()));

-- Notifications ------------------------------------------------------------

alter table notifications add column job_id uuid references jobs(id) on delete cascade;
alter table notifications add column moved_from text;
alter table notifications drop constraint notifications_kind_check;
alter table notifications add constraint notifications_kind_check
  check (kind in ('assigned','rescheduled','checked','completed','moved'));

update notifications n set task_id = n.item_id where n.item_id is not null and exists (select 1 from tasks t where t.id = n.item_id);
update notifications n set job_id = t.job_id from tasks t where t.id = n.task_id;
update notifications n set job_id = l.job_id from checklists l where l.id = n.list_id and n.job_id is null;

-- Every notice remembers its job, and nothing is ever sent about a private item.
create function place_notification() returns trigger
language plpgsql security definer set search_path = '' as $$
declare t public.tasks;
begin
  if new.task_id is null then return new; end if;
  select * into t from public.tasks where id = new.task_id;
  if t.private_to is not null then return null; end if;
  new.job_id := coalesce(new.job_id, t.job_id);
  return new;
end $$;
create trigger notifications_place before insert on notifications
  for each row execute function place_notification();

create function day_and_time(d date, at time) returns text
language sql immutable set search_path = '' as $$
  select coalesce(to_char(d, 'Dy, Mon FMDD') || coalesce(' ' || to_char(at, 'FMHH12:MI AM'), ''), 'no date')
$$;

-- Someone who isn't an admin moved a scheduled item: tell the admins, in the app and on their phones.
create function notify_moved() returns trigger
language plpgsql security definer set search_path = '' as $$
declare me text := public.my_email(); mover text; job_name text; was text; now_at text; admin record;
begin
  if pg_trigger_depth() > 1 or auth.uid() is null or public.is_admin() or new.private_to is not null
     or old.scheduled_date is null
     or (new.scheduled_date, new.start_time, new.duration_minutes, new.extra_blocks)
        is not distinct from (old.scheduled_date, old.start_time, old.duration_minutes, old.extra_blocks) then
    return null;
  end if;
  select coalesce(nullif(nickname, ''), nullif(name, ''), split_part(email, '@', 1)) into mover from public.members where email = me;
  select name into job_name from public.jobs where id = new.job_id;
  now_at := public.day_and_time(new.scheduled_date, new.start_time);
  for admin in select email from public.members where role = 'admin' and email is distinct from me loop
    -- Changing the day and then the time is one move: keep where it started until the phone alert goes out.
    select moved_from into was from public.notifications
      where task_id = new.id and recipient = admin.email and kind = 'moved' and read_at is null and pushed_at is null
      order by created_at desc limit 1;
    was := coalesce(was, public.day_and_time(old.scheduled_date, old.start_time));
    delete from public.notifications
      where task_id = new.id and recipient = admin.email and read_at is null and kind in ('moved', 'rescheduled');
    insert into public.notifications (recipient, task_id, kind, title, body, moved_from)
    values (admin.email, new.id, 'moved', coalesce(nullif(new.title, ''), 'Untitled item'),
      concat_ws(' · ', mover || ' moved it', coalesce(job_name, 'Shop'),
        case when was = now_at then 'length or added days changed, ' || now_at else was || ' → ' || now_at end), was);
  end loop;
  return null;
end $$;
-- Named to run after tasks_notify, so an admin on the item gets one notice, not two.
create trigger tasks_notify_moved after update of scheduled_date, start_time, duration_minutes, extra_blocks on tasks
  for each row execute function notify_moved();

-- Check-offs, as checklists did it: in the app for each item, on the phone when a whole heading is finished.
create function notify_checked() returns trigger
language plpgsql security definer set search_path = '' as $$
declare me text := public.my_email(); ticked boolean; finished boolean; what text; place text;
begin
  if pg_trigger_depth() > 1 or new.parent_id is not null or new.private_to is not null then return null; end if;
  ticked := old.done_at is null and new.done_at is not null;
  if not ticked and not (old.done_at is not null and new.done_at is null) then return null; end if;
  what := coalesce(nullif(new.title, ''), 'Untitled item');
  place := concat_ws(' · ', coalesce((select name from public.jobs where id = new.job_id), 'Shop'), nullif(new.list_title, ''));
  if not ticked then
    delete from public.notifications where task_id = new.id and kind = 'checked' and read_at is null;
    delete from public.notifications where kind = 'completed' and read_at is null and body = place;
    return null;
  end if;
  delete from public.notifications where task_id = new.id and kind = 'assigned' and read_at is null;
  finished := new.list_title <> '' and not exists (select 1 from public.tasks t
    where t.list_title = new.list_title and t.job_id is not distinct from new.job_id
      and t.private_to is null and t.done_at is null);
  if finished then
    insert into public.notifications (recipient, task_id, kind, title, body)
    select m.email, new.id, 'completed', new.list_title, place
    from public.members m where m.checklist_alerts and m.email is distinct from me;
  else
    -- pushed_at is filled in so the phone sender skips it
    insert into public.notifications (recipient, task_id, kind, title, body, pushed_at)
    select m.email, new.id, 'checked', what, place, now()
    from public.members m where m.checklist_alerts and m.email is distinct from me;
  end if;
  return null;
end $$;
create trigger tasks_notify_checked after update of done_at on tasks
  for each row execute function notify_checked();

revoke execute on function one_item_kind(), place_notification(), day_and_time(date, time), notify_moved(), notify_checked() from public, anon, authenticated;

alter publication supabase_realtime add table item_photos;

commit;
