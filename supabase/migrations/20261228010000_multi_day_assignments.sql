-- A duration of 1440 minutes is one full day; whole multiples of it are several days.
alter table tasks drop constraint if exists tasks_duration_minutes_check;
alter table tasks add constraint tasks_duration_minutes_check
  check (duration_minutes between 15 and 1440 or (duration_minutes % 1440 = 0 and duration_minutes between 1440 and 43200));
