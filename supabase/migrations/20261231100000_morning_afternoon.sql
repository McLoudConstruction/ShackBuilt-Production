-- "Sometime in the morning / afternoon", for work without an exact start time.
begin;

alter table tasks add column day_part text not null default '' check (day_part in ('', 'am', 'pm'));

-- Reschedule alerts say Morning or Afternoon too.
create function day_and_time(d date, at time, part text) returns text
language sql immutable set search_path = '' as $$
  select public.day_and_time(d, at) || case when d is null or at is not null then '' when part = 'am' then ' morning' when part = 'pm' then ' afternoon' else '' end
$$;
revoke execute on function day_and_time(date, time, text) from public, anon, authenticated;

create or replace function notify_moved() returns trigger
language plpgsql security definer set search_path = '' as $$
declare me text := public.my_email(); mover text; job_name text; was text; now_at text; lead record;
begin
  if pg_trigger_depth() > 1 or auth.uid() is null or me in (select public.alert_recipients()) or new.private_to is not null
     or old.scheduled_date is null
     or (new.scheduled_date, new.start_time, new.day_part, new.duration_minutes, new.extra_blocks)
        is not distinct from (old.scheduled_date, old.start_time, old.day_part, old.duration_minutes, old.extra_blocks) then
    return null;
  end if;
  select coalesce(nullif(nickname, ''), nullif(name, ''), split_part(email, '@', 1)) into mover from public.members where email = me;
  select name into job_name from public.jobs where id = new.job_id;
  now_at := public.day_and_time(new.scheduled_date, new.start_time, new.day_part);
  for lead in select r as email from public.alert_recipients() r where r is distinct from me loop
    -- Changing the day and then the time is one move: keep where it started until the phone alert goes out.
    select moved_from into was from public.notifications
      where task_id = new.id and recipient = lead.email and kind = 'moved' and read_at is null and pushed_at is null
      order by created_at desc limit 1;
    was := coalesce(was, public.day_and_time(old.scheduled_date, old.start_time, old.day_part));
    delete from public.notifications
      where task_id = new.id and recipient = lead.email and read_at is null and kind in ('moved', 'rescheduled');
    insert into public.notifications (recipient, task_id, kind, title, body, moved_from)
    values (lead.email, new.id, 'moved', coalesce(nullif(new.title, ''), 'Untitled item'),
      concat_ws(' · ', mover || ' moved it', coalesce(job_name, 'Shop'),
        case when was = now_at then 'length or added days changed, ' || now_at else was || ' → ' || now_at end), was);
  end loop;
  return null;
end $$;

drop trigger tasks_notify_moved on tasks;
create trigger tasks_notify_moved after update of scheduled_date, start_time, day_part, duration_minutes, extra_blocks on tasks
  for each row execute function notify_moved();

commit;
