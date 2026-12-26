-- Optional times for the schedule's day view.
begin;
alter table tasks add column start_time time;
alter table tasks add column end_time time;

-- Same as before, and a time change now counts as rescheduled.
create or replace function notify_assignee() returns trigger
language plpgsql security definer set search_path = '' as $$
declare job_name text; what text;
begin
  if tg_op = 'UPDATE' then
    if new.assigned_to is not distinct from old.assigned_to
       and new.scheduled_date is not distinct from old.scheduled_date
       and new.start_time is not distinct from old.start_time then
      return new;
    end if;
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
      coalesce('Scheduled ' || to_char(new.scheduled_date, 'Dy, Mon FMDD')
        || coalesce(' at ' || to_char(new.start_time, 'FMHH12:MI AM'), ''), 'Not scheduled yet')));
  return new;
end $$;
drop trigger tasks_notify on tasks;
create trigger tasks_notify after insert or update of assigned_to, scheduled_date, start_time on tasks
  for each row execute function notify_assignee();
commit;
