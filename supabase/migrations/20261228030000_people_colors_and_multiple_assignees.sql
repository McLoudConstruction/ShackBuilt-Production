-- A calendar color per person, and more than one person on an assignment.
alter table members add column if not exists color text not null default '';
-- assigned_to stays the first person; anyone else is listed here.
alter table tasks add column if not exists also_assigned text[] not null default '{}';

-- Everyone on an assignment hears about it, and about a date change. Nobody is told twice.
create or replace function notify_assignee() returns trigger
language plpgsql security definer set search_path = '' as $$
declare job_name text; who_now text[]; who_before text[] := '{}'; moved boolean := false;
begin
  who_now := array_remove(new.also_assigned || new.assigned_to, null);
  if tg_op = 'UPDATE' then
    who_before := array_remove(old.also_assigned || old.assigned_to, null);
    moved := new.scheduled_date is distinct from old.scheduled_date;
    delete from public.notifications
      where task_id = new.id and read_at is null and (moved or recipient <> all (who_now));
  end if;
  if new.done_at is not null then return new; end if;
  select name into job_name from public.jobs where id = new.job_id;
  insert into public.notifications (recipient, task_id, kind, title, body)
  select distinct m.email, new.id, case when m.email = any (who_before) then 'rescheduled' else 'assigned' end, new.title,
    concat_ws(' · ', coalesce(job_name, 'General'),
      coalesce('Scheduled ' || to_char(new.scheduled_date, 'Dy, Mon FMDD'), 'Not scheduled yet'))
  from public.members m
  where m.email = any (who_now) and m.email is distinct from public.my_email()
    and (moved or m.email <> all (who_before));
  return new;
end $$;
drop trigger if exists tasks_notify on tasks;
create trigger tasks_notify after insert or update of assigned_to, also_assigned, scheduled_date on tasks
  for each row execute function notify_assignee();
