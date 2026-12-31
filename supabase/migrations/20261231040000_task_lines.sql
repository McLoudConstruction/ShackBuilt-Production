-- Sub-lines on an Assignment. Each line is a task of its own, so its date and time are on the job's schedule.
-- A line is scheduled once it has a date and confirmed once done_at is set. The Assignment follows its lines.
begin;

alter table tasks add column parent_id uuid references tasks(id) on delete cascade;
create index on tasks (parent_id);

create or replace function shape_task_line() returns trigger
language plpgsql security definer set search_path = '' as $$
declare p public.tasks;
begin
  if new.parent_id is null then return new; end if;
  select * into p from public.tasks where id = new.parent_id;
  if p.id is null or p.kind <> 'todo' or p.parent_id is not null
     or exists (select 1 from public.tasks where parent_id = new.id) then
    raise exception 'Lines can only be added under an Assignment, one level deep.';
  end if;
  new.kind := 'todo';
  new.job_id := p.job_id;
  -- A new date, time or person needs confirming again. Cascades (a member's email or removal) don't count.
  if tg_op = 'UPDATE' and pg_trigger_depth() = 1 and old.done_at is not null and new.done_at is not distinct from old.done_at
     and (new.scheduled_date, new.start_time, new.duration_minutes, new.assignee, new.assigned_to, new.also_assigned)
       is distinct from (old.scheduled_date, old.start_time, old.duration_minutes, old.assignee, old.assigned_to, old.also_assigned) then
    new.done_at := null;
  end if;
  if new.scheduled_date is null then new.done_at := null; end if;
  return new;
end $$;
create trigger tasks_line before insert or update on tasks
  for each row execute function shape_task_line();

create or replace function roll_up_lines() returns trigger
language plpgsql security definer set search_path = '' as $$
declare pid uuid; total int; confirmed int;
begin
  if tg_op = 'UPDATE' and new.parent_id is null then
    if new.job_id is distinct from old.job_id then
      update public.tasks set job_id = new.job_id where parent_id = new.id;
    end if;
    return null;
  end if;
  pid := case when tg_op = 'DELETE' then old.parent_id else new.parent_id end;
  if pid is null then return null; end if;
  -- Locked so two people confirming the last two lines can't both miss that all are done.
  perform 1 from public.tasks where id = pid for no key update;
  select count(*), count(done_at) into total, confirmed from public.tasks where parent_id = pid;
  if total = 0 then return null; end if;
  update public.tasks set done_at = case when total = confirmed then coalesce(done_at, now()) end
    where id = pid and (done_at is not null) <> (total = confirmed);
  return null;
end $$;
create trigger tasks_roll_up after insert or update or delete on tasks
  for each row execute function roll_up_lines();

-- As before, plus: whoever is on an Assignment can add, fill in and remove its lines.
create or replace function guard_todos() returns trigger
language plpgsql security definer set search_path = '' as $$
declare me text := public.my_email(); pid uuid;
begin
  if auth.uid() is null or public.is_admin() or pg_trigger_depth() > 1 then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  pid := case when tg_op = 'INSERT' then new.parent_id else old.parent_id end;
  if pid is not null
     and exists (select 1 from public.tasks p where p.id = pid and (p.assigned_to = me or me = any (p.also_assigned)))
     and (tg_op <> 'UPDATE' or (new.parent_id = old.parent_id and new.job_id = old.job_id and new.kind = old.kind)) then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  if tg_op = 'INSERT' and (new.kind = 'todo' or new.parent_id is not null) then
    raise exception 'Only admins can add To Dos.';
  end if;
  if tg_op = 'DELETE' and old.kind = 'todo' then
    raise exception 'Only admins can delete To Dos.';
  end if;
  if tg_op = 'UPDATE' and (old.kind = 'todo' or new.kind = 'todo')
     and (to_jsonb(new) - 'done_at') <> (to_jsonb(old) - 'done_at') then
    raise exception 'Only admins can change To Dos.';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;

revoke execute on function shape_task_line(), roll_up_lines() from public, anon, authenticated;

commit;
