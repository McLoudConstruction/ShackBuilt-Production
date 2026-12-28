-- Forms filled out on a job. The questions live in the app (src/forms.ts); this keeps the answers and signatures.
create table job_forms (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references jobs(id) on delete cascade,
  kind text not null,
  form_date date not null,
  filled_by text not null default my_email(),
  filled_by_name text not null default '',
  checks jsonb not null default '{}',
  signatures jsonb not null default '{}', -- slot -> {image, name, at}
  created_at timestamptz not null default now()
);
create index job_forms_job_id_idx on job_forms (job_id);

-- A signed form can't change underneath the signature; remove the signature first.
create function lock_signed_form() returns trigger
language plpgsql set search_path = '' as $$
begin
  if old.signatures <> '{}' and (new.checks, new.form_date, new.kind, new.job_id, new.filled_by, new.filled_by_name)
     is distinct from (old.checks, old.form_date, old.kind, old.job_id, old.filled_by, old.filled_by_name) then
    raise exception 'This form is signed. Remove the signatures to change it.';
  end if;
  return new;
end $$;
create trigger job_forms_lock before update on job_forms for each row execute function lock_signed_form();

-- One item or one signature at a time, so two phones on the same form don't overwrite each other.
create function set_form_check(form uuid, item text, checked boolean) returns void
language sql security invoker set search_path = '' as $$
  update public.job_forms set checks = checks || jsonb_build_object(item, checked) where id = form
$$;
create function set_form_signature(form uuid, slot text, signature jsonb) returns void
language sql security invoker set search_path = '' as $$
  update public.job_forms set signatures = case when signature is null then signatures - slot
    else signatures || jsonb_build_object(slot, signature) end where id = form
$$;

alter table job_forms enable row level security;
create policy job_forms_members on job_forms for all to authenticated using (is_member()) with check (is_member());
alter publication supabase_realtime add table job_forms;
grant select, insert, update, delete on job_forms to authenticated;
grant execute on function set_form_check(uuid, text, boolean), set_form_signature(uuid, text, jsonb) to authenticated;
