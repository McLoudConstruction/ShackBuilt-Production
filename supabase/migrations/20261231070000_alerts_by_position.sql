-- Reschedule and check-off alerts go by job position, not app access.
begin;

-- PMs and Senior PMs. Until anyone has one of those positions, admins, so alerts are never silently lost.
create function alert_recipients() returns setof text
language sql stable security definer set search_path = '' as $$
  select email from public.members where position in ('Senior PM', 'PM')
  union all
  select email from public.members where role = 'admin'
    and not exists (select 1 from public.members where position in ('Senior PM', 'PM'))
$$;
revoke execute on function alert_recipients() from public, anon, authenticated;

-- Someone who isn't one of them moved a scheduled task.
create or replace function notify_moved() returns trigger
language plpgsql security definer set search_path = '' as $$
declare me text := public.my_email(); mover text; job_name text; was text; now_at text; lead record;
begin
  if pg_trigger_depth() > 1 or auth.uid() is null or me in (select public.alert_recipients()) or new.private_to is not null
     or old.scheduled_date is null
     or (new.scheduled_date, new.start_time, new.duration_minutes, new.extra_blocks)
        is not distinct from (old.scheduled_date, old.start_time, old.duration_minutes, old.extra_blocks) then
    return null;
  end if;
  select coalesce(nullif(nickname, ''), nullif(name, ''), split_part(email, '@', 1)) into mover from public.members where email = me;
  select name into job_name from public.jobs where id = new.job_id;
  now_at := public.day_and_time(new.scheduled_date, new.start_time);
  for lead in select r as email from public.alert_recipients() r where r is distinct from me loop
    -- Changing the day and then the time is one move: keep where it started until the phone alert goes out.
    select moved_from into was from public.notifications
      where task_id = new.id and recipient = lead.email and kind = 'moved' and read_at is null and pushed_at is null
      order by created_at desc limit 1;
    was := coalesce(was, public.day_and_time(old.scheduled_date, old.start_time));
    delete from public.notifications
      where task_id = new.id and recipient = lead.email and read_at is null and kind in ('moved', 'rescheduled');
    insert into public.notifications (recipient, task_id, kind, title, body, moved_from)
    values (lead.email, new.id, 'moved', coalesce(nullif(new.title, ''), 'Untitled item'),
      concat_ws(' · ', mover || ' moved it', coalesce(job_name, 'Shop'),
        case when was = now_at then 'length or added days changed, ' || now_at else was || ' → ' || now_at end), was);
  end loop;
  return null;
end $$;

create or replace function notify_checked() returns trigger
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
    select r, new.id, 'completed', new.list_title, place
    from public.alert_recipients() r where r is distinct from me;
  else
    -- pushed_at is filled in so the phone sender skips it
    insert into public.notifications (recipient, task_id, kind, title, body, pushed_at)
    select r, new.id, 'checked', what, place, now()
    from public.alert_recipients() r where r is distinct from me;
  end if;
  return null;
end $$;

commit;
