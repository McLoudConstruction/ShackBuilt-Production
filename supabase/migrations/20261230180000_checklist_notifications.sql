-- Checklist notifications. Nothing is sent about a private list.
-- assigned: the assignee (in app and phone). checked: alert people, in app only.
-- completed: alert people (in app and phone). Nobody is told about their own change.
alter table members add column checklist_alerts boolean not null default false;
update members set checklist_alerts = true where role = 'admin';

alter table notifications add column list_id uuid references checklists(id) on delete cascade;
alter table notifications add column item_id uuid references checklist_items(id) on delete cascade;
alter table notifications drop constraint notifications_kind_check;
alter table notifications add constraint notifications_kind_check check (kind in ('assigned','rescheduled','checked','completed'));
create index on notifications (list_id);
create index on notifications (item_id);

-- "Job name · List name"
create function checklist_place(l checklists) returns text
language sql stable security definer set search_path = '' as $$
  select concat_ws(' · ', coalesce((select name from public.jobs where id = l.job_id), 'General'), l.title)
$$;

create function notify_checklist_item() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  l public.checklists; me text := public.my_email(); what text; finished boolean;
  reassigned boolean; ticked boolean; unticked boolean := false;
begin
  if pg_trigger_depth() > 1 then return new; end if; -- a member's email change or removal
  -- Locked so two people ticking the last two items can't both miss that the list is finished.
  select * into l from public.checklists where id = new.list_id for no key update;
  if tg_op = 'INSERT' then
    reassigned := new.assigned_to is not null;
    ticked := new.done_at is not null;
  else
    reassigned := new.assigned_to is distinct from old.assigned_to;
    ticked := old.done_at is null and new.done_at is not null;
    unticked := old.done_at is not null and new.done_at is null;
  end if;
  if reassigned then
    delete from public.notifications where item_id = new.id and kind = 'assigned' and read_at is null;
  end if;
  if unticked then
    delete from public.notifications where item_id = new.id and kind = 'checked' and read_at is null;
  end if;
  select count(*) > 0 and count(*) = count(done_at) into finished from public.checklist_items where list_id = l.id;
  if not finished then
    delete from public.notifications where list_id = l.id and kind = 'completed' and read_at is null;
  end if;
  if not l.shared then return new; end if;
  what := coalesce(nullif(new.title, ''), 'Untitled item');
  if reassigned and new.done_at is null and new.assigned_to is distinct from me and new.assigned_to is not null then
    insert into public.notifications (recipient, kind, title, body, list_id, item_id)
    values (new.assigned_to, 'assigned', what,
      concat_ws(' · ', public.checklist_place(l), 'Due ' || to_char(new.due_date, 'Dy, Mon FMDD')), l.id, new.id);
  end if;
  if ticked then
    delete from public.notifications where item_id = new.id and kind = 'assigned' and read_at is null;
    if finished then
      delete from public.notifications where list_id = l.id and kind = 'completed' and read_at is null;
      insert into public.notifications (recipient, kind, title, body, list_id)
      select m.email, 'completed', l.title, public.checklist_place(l), l.id
      from public.members m where m.checklist_alerts and m.email is distinct from me;
    else
      -- pushed_at is filled in so the phone sender skips it
      insert into public.notifications (recipient, kind, title, body, list_id, item_id, pushed_at)
      select m.email, 'checked', what, public.checklist_place(l), l.id, new.id, now()
      from public.members m where m.checklist_alerts and m.email is distinct from me;
    end if;
  end if;
  return new;
end $$;
create trigger checklist_items_notify after insert or update of assigned_to, done_at on checklist_items
  for each row execute function notify_checklist_item();

-- Sharing tells the people already assigned. Unsharing takes every notice about the list back.
create function notify_checklist_shared() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.shared and not new.shared then
    delete from public.notifications where list_id = new.id;
  elsif new.shared and not old.shared then
    insert into public.notifications (recipient, kind, title, body, list_id, item_id)
    select i.assigned_to, 'assigned', coalesce(nullif(i.title, ''), 'Untitled item'),
      concat_ws(' · ', public.checklist_place(new), 'Due ' || to_char(i.due_date, 'Dy, Mon FMDD')), new.id, i.id
    from public.checklist_items i
    where i.list_id = new.id and i.done_at is null and i.assigned_to is not null
      and i.assigned_to is distinct from public.my_email();
  end if;
  return null;
end $$;
create trigger checklists_notify after update of shared on checklists
  for each row execute function notify_checklist_shared();

revoke execute on function checklist_place(checklists), notify_checklist_item(), notify_checklist_shared() from public, anon, authenticated;
