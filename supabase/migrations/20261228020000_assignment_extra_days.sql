-- Further days on one assignment, each {date, start, minutes}. The first day stays in the existing columns.
alter table tasks add column if not exists extra_blocks jsonb not null default '[]';
