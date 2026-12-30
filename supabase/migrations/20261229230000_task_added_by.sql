-- Who added each task or assignment. The database fills it in from the login, so the app can't set or change it.
-- Items added before this have no name, because it was never recorded.
alter table tasks add column if not exists created_by text;

create or replace function stamp_created_by() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.created_by := case when tg_op = 'INSERT' then public.my_email() else old.created_by end;
  return new;
end $$;
revoke execute on function stamp_created_by() from public, anon;

drop trigger if exists tasks_created_by on tasks;
create trigger tasks_created_by before insert or update on tasks
  for each row execute function stamp_created_by();
