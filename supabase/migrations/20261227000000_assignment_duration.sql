-- Assignments are scheduled by start time and length instead of start and end time.
begin;
alter table tasks add column duration_minutes int check (duration_minutes between 15 and 1440);
update tasks set duration_minutes = greatest(15, extract(epoch from end_time - start_time) / 60)
  where start_time is not null and end_time > start_time;
alter table tasks drop column end_time;
commit;
