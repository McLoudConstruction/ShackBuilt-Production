-- A reminder about one task, sent by a teammate to one person. Shows in the app only.
begin;

alter table notifications drop constraint notifications_kind_check;
alter table notifications add constraint notifications_kind_check
  check (kind in ('assigned','rescheduled','checked','completed','moved','reminder'));

-- The app can't write notifications itself, so this is the one way to send a reminder.
create function send_reminder(task uuid, person text) returns void
language plpgsql security definer set search_path = '' as $$
declare me text := public.my_email(); t public.tasks; sender text; job_name text;
begin
  if not public.is_member() then raise exception 'Not allowed.'; end if;
  select * into t from public.tasks where id = task and private_to is null;
  if t.id is null then raise exception 'That task can''t be shared.'; end if;
  if not exists (select 1 from public.members where email = person) then raise exception 'That person isn''t on the team.'; end if;
  select coalesce(nullif(nickname, ''), nullif(name, ''), split_part(email, '@', 1)) into sender from public.members where email = me;
  select name into job_name from public.jobs where id = t.job_id;
  -- One unread reminder per person per task, so tapping twice doesn't stack them.
  delete from public.notifications where task_id = t.id and recipient = person and kind = 'reminder' and read_at is null;
  -- pushed_at is filled in so the phone sender skips it
  insert into public.notifications (recipient, task_id, kind, title, body, pushed_at)
  values (person, t.id, 'reminder', coalesce(nullif(t.title, ''), 'Untitled task'),
    concat_ws(' · ', 'From ' || sender, coalesce(job_name, 'Shop')), now());
end $$;
revoke execute on function send_reminder(uuid, text) from public, anon;
grant execute on function send_reminder(uuid, text) to authenticated;

commit;
