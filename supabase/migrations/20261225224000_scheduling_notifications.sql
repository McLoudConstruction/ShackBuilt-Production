-- Dashboard, scheduling, To Dos and notifications.
begin;

alter table jobs add column kickoff_date date;

alter table tasks add column assigned_to text references members(email) on update cascade on delete set null;
alter table tasks add column scheduled_date date;
alter table tasks drop constraint tasks_kind_check;
alter table tasks add constraint tasks_kind_check check (kind in ('weekly','check','todo'));
alter table tasks add constraint tasks_todo_has_job check (kind <> 'todo' or job_id is not null);
create index on tasks (assigned_to);
create index on tasks (scheduled_date);

create or replace function my_email() returns text
language sql stable security definer set search_path = '' as $$
  select lower(u.email) from auth.users u where u.id = auth.uid()
$$;

-- Only admins create, edit, assign or delete To Dos. Anyone on the team can tick one done.
create or replace function guard_todos() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or public.is_admin() then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  if tg_op = 'INSERT' and new.kind = 'todo' then
    raise exception 'Only admins can add To Dos.';
  end if;
  -- pg_trigger_depth() > 1 means a cascade (job or member removed), which admins' own actions drive
  if tg_op = 'DELETE' and old.kind = 'todo' and pg_trigger_depth() = 1 then
    raise exception 'Only admins can delete To Dos.';
  end if;
  if tg_op = 'UPDATE' and pg_trigger_depth() = 1 and (old.kind = 'todo' or new.kind = 'todo')
     and (to_jsonb(new) - 'done_at') <> (to_jsonb(old) - 'done_at') then
    raise exception 'Only admins can change To Dos.';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
create trigger tasks_guard_todos before insert or update or delete on tasks
  for each row execute function guard_todos();

-- One row per thing a person should hear about. Written only by the trigger below.
create table notifications (
  id uuid primary key default gen_random_uuid(),
  recipient text not null references members(email) on update cascade on delete cascade,
  task_id uuid references tasks(id) on delete cascade,
  kind text not null check (kind in ('assigned','rescheduled')),
  title text not null,
  body text not null default '',
  created_at timestamptz not null default now(),
  read_at timestamptz,
  emailed_at timestamptz
);
create index on notifications (recipient, created_at);
create index on notifications (task_id);

create or replace function notify_assignee() returns trigger
language plpgsql security definer set search_path = '' as $$
declare job_name text; what text;
begin
  if tg_op = 'UPDATE' then
    if new.assigned_to is not distinct from old.assigned_to
       and new.scheduled_date is not distinct from old.scheduled_date then
      return new;
    end if;
    -- an unread notice about the old assignment or date is out of date
    delete from public.notifications
      where task_id = new.id and read_at is null and recipient = old.assigned_to;
  end if;
  if new.assigned_to is null or new.done_at is not null
     or new.assigned_to is not distinct from public.my_email() then
    return new;
  end if;
  what := case when tg_op = 'UPDATE' and new.assigned_to is not distinct from old.assigned_to
               then 'rescheduled' else 'assigned' end;
  select name into job_name from public.jobs where id = new.job_id;
  insert into public.notifications (recipient, task_id, kind, title, body)
  values (new.assigned_to, new.id, what, new.title,
    concat_ws(' · ', coalesce(job_name, 'General'),
      coalesce('Scheduled ' || to_char(new.scheduled_date, 'Dy, Mon FMDD'), 'Not scheduled yet')));
  return new;
end $$;
create trigger tasks_notify after insert or update of assigned_to, scheduled_date on tasks
  for each row execute function notify_assignee();

alter table notifications enable row level security;
create policy notifications_read on notifications for select to authenticated
  using (is_member() and recipient = my_email());
create policy notifications_mark on notifications for update to authenticated
  using (is_member() and recipient = my_email()) with check (recipient = my_email());
revoke all on notifications from anon, authenticated;
grant select on notifications to authenticated;
grant update (read_at) on notifications to authenticated;
grant select, update on notifications to service_role;
alter publication supabase_realtime add table notifications;

revoke execute on function my_email(), guard_todos(), notify_assignee() from public, anon;
grant execute on function my_email() to authenticated;

commit;
