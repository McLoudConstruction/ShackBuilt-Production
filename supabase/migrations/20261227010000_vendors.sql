-- Vendor names copied from JobTread, offered in the Trade field. Only the sync writes here.
begin;
create table vendors (
  jobtread_id text primary key,
  name text not null
);
alter table vendors enable row level security;
create policy vendors_read on vendors for select to authenticated using (is_member());
revoke all on vendors from anon, authenticated;
grant select on vendors to authenticated;
grant select, insert, update, delete on vendors to service_role;
alter publication supabase_realtime add table vendors;
commit;
