-- 1. Fixed colors, so adding an email later doesn't change anyone's.
update members m set color = (array['#1d5fa8','#2f7d32','#b45309','#6d3fb5','#b0306a','#0f766e','#795548','#283593'])[((n.r - 1) % 8) + 1]
from (select email, row_number() over (order by email) r from members) n
where n.email = m.email and m.color = '';

-- 2. People can be added before they have an email (a placeholder ending @no-email.invalid).
--    Foreign keys follow an email change; the extra-assignee list needs help.
create or replace function follow_member_email() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    update public.tasks set also_assigned = array_remove(also_assigned, old.email) where old.email = any (also_assigned);
  elsif new.email <> old.email then
    update public.tasks set also_assigned = array_replace(also_assigned, old.email, new.email) where old.email = any (also_assigned);
  end if;
  return null;
end $$;
drop trigger if exists members_follow_email on members;
create trigger members_follow_email after update of email or delete on members
  for each row execute function follow_member_email();

-- 3. The "Internal" names from the old sheets become "Assigned to".
--    A name matches a person exactly, or by first name when only one person fits.
create or replace function match_member(who text) returns text
language sql stable security definer set search_path = '' as $$
  with m as (select email, lower(btrim(name)) n from public.members where btrim(name) <> ''),
  exact as (select email from m where n = lower(who)),
  near as (select email from m where starts_with(lower(who), n || ' ') or starts_with(n, lower(who) || ' '))
  select case when (select count(*) from exact) = 1 then (select email from exact)
              when (select count(*) from exact) = 0 and (select count(*) from near) = 1 then (select email from near) end
$$;

create or replace function assign_internal(t tasks) returns tasks
language plpgsql security definer set search_path = '' as $$
declare part text; found text; rest text[] := '{}'; people text[];
begin
  people := array_remove(array[t.assigned_to] || t.also_assigned, null);
  foreach part in array regexp_split_to_array(btrim(t.internal), '\s*(&|/|,|\+|\yand\y)\s*', 'i') loop
    continue when part = '';
    found := public.match_member(part);
    if found is null then rest := rest || part;
    elsif not found = any (people) then people := people || found;
    end if;
  end loop;
  t.assigned_to := people[1];
  t.also_assigned := coalesce(people[2:], '{}');
  t.internal := array_to_string(rest, ' & ');
  return t;
end $$;

-- Converting is bookkeeping, so it sends no notifications.
create or replace function convert_internal_names() returns void
language plpgsql security definer set search_path = '' as $$
declare t public.tasks; n public.tasks;
begin
  perform set_config('app.quiet', 'on', true);
  for t in select * from public.tasks where btrim(internal) <> '' loop
    n := public.assign_internal(t);
    if n.internal is distinct from t.internal then
      update public.tasks set assigned_to = n.assigned_to, also_assigned = n.also_assigned, internal = n.internal where id = t.id;
    end if;
  end loop;
  perform set_config('app.quiet', 'off', true);
end $$;

create or replace function members_convert_internal() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public.convert_internal_names();
  return null;
end $$;
drop trigger if exists members_internal on members;
create trigger members_internal after insert or update of name on members
  for each statement execute function members_convert_internal();

create or replace function tasks_convert_internal() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if btrim(new.internal) <> '' then new := public.assign_internal(new); end if;
  return new;
end $$;
drop trigger if exists tasks_internal on tasks;
create trigger tasks_internal before insert on tasks
  for each row execute function tasks_convert_internal();

revoke execute on function follow_member_email(), match_member(text), assign_internal(tasks), convert_internal_names(), members_convert_internal(), tasks_convert_internal() from public, anon, authenticated;

-- Same notices as before, but none for bookkeeping changes (conversion, or an email being added).
create or replace function notify_assignee() returns trigger
language plpgsql security definer set search_path = '' as $$
declare job_name text; who_now text[]; who_before text[] := '{}'; moved boolean := false;
begin
  if current_setting('app.quiet', true) = 'on' or pg_trigger_depth() > 1 then return new; end if;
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

select convert_internal_names();
