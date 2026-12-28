-- Written-in answers on a form (dates, locations, notes): field id -> text.
alter table job_forms add column answers jsonb not null default '{}';

create or replace function lock_signed_form() returns trigger
language plpgsql set search_path = '' as $$
begin
  if old.signatures <> '{}' and (new.checks, new.answers, new.form_date, new.kind, new.job_id, new.filled_by, new.filled_by_name)
     is distinct from (old.checks, old.answers, old.form_date, old.kind, old.job_id, old.filled_by, old.filled_by_name) then
    raise exception 'This form is signed. Remove the signatures to change it.';
  end if;
  return new;
end $$;

create function set_form_answer(form uuid, field text, answer text) returns void
language sql security invoker set search_path = '' as $$
  update public.job_forms set answers = answers || jsonb_build_object(field, answer) where id = form
$$;
grant execute on function set_form_answer(uuid, text, text) to authenticated;
