alter table members add column if not exists nickname text not null default '';

-- Names on old sheets can match either the name or the nickname.
create or replace function match_member(who text) returns text
language sql stable security definer set search_path = '' as $$
  with m as (
    select email, lower(btrim(name)) n from public.members where btrim(name) <> ''
    union select email, lower(btrim(nickname)) from public.members where btrim(nickname) <> ''),
  exact as (select distinct email from m where n = lower(who)),
  near as (select distinct email from m where starts_with(lower(who), n || ' ') or starts_with(n, lower(who) || ' '))
  select case when (select count(*) from exact) = 1 then (select email from exact)
              when (select count(*) from exact) = 0 and (select count(*) from near) = 1 then (select email from near) end
$$;

drop trigger if exists members_internal on members;
create trigger members_internal after insert or update of name, nickname on members
  for each statement execute function members_convert_internal();
select convert_internal_names();
