-- A form is only listed once someone saves it. updated_at stops one phone saving over another's changes.
alter table job_forms add column saved_at timestamptz, add column updated_at timestamptz not null default now();

-- Keep anything already filled in; untouched blank starts drop out of the list (nothing is deleted).
update job_forms set saved_at = created_at where checks <> '{}' or signatures <> '{}'
  or exists (select 1 from jsonb_each_text(answers) a where a.key not in ('start', 'end') and a.value <> '');

-- The app now saves a whole form at once. Content is locked only while an existing signature stays on it,
-- so removing a signature, correcting and signing again can be saved together.
create or replace function lock_signed_form() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := clock_timestamp();
  if (new.checks, new.answers, new.form_date, new.kind, new.job_id, new.filled_by, new.filled_by_name)
     is distinct from (old.checks, old.answers, old.form_date, old.kind, old.job_id, old.filled_by, old.filled_by_name)
     and exists (select 1 from jsonb_each(old.signatures) s where new.signatures -> s.key = s.value) then
    raise exception 'This form is signed. Remove the signatures to change it.';
  end if;
  return new;
end $$;
