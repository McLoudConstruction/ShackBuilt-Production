-- Who to call for each subcontractor. Kept once per name, so every task with that name shows it.
begin;

alter table subcontractors
  add column contact text not null default '',
  add column phone text not null default '',
  add column email text not null default '';

-- Changes one detail at a time, so two people editing different fields don't undo each other.
create function save_sub_contact(sub text, field text, value text) returns void
language plpgsql security definer set search_path = '' as $$
declare typed text := btrim(sub); v text := btrim(value);
begin
  if not public.is_member() then raise exception 'Not allowed.'; end if;
  if typed = '' or field not in ('contact', 'phone', 'email') then raise exception 'Nothing to save.'; end if;
  -- JobTread vendors aren't in this table until someone uses or edits them.
  insert into public.subcontractors (name) values (typed) on conflict do nothing;
  update public.subcontractors set
    contact = case when field = 'contact' then v else contact end,
    phone = case when field = 'phone' then v else phone end,
    email = case when field = 'email' then v else email end
  where lower(name) = lower(typed);
end $$;
revoke execute on function save_sub_contact(text, text, text) from public, anon;
grant execute on function save_sub_contact(text, text, text) to authenticated;

commit;
