-- One-time: open line items added by the PDF import become Assignments on their jobs.
-- Only tasks that match an open item in an imported meeting are changed.
update tasks t set kind = 'todo'
where t.kind = 'weekly' and t.done_at is null and t.job_id is not null
  and exists (
    select 1 from meetings m,
      jsonb_array_elements(m.snapshot->'jobs') j,
      jsonb_array_elements(j->'next') x
    where m.snapshot->>'imported' = 'true'
      and j->>'id' = t.job_id::text
      and x->>'done_at' is null
      and btrim(x->>'title') = t.title);
