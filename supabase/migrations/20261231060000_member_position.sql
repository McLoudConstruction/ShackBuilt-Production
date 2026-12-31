-- Job position. Separate from role, which only controls what someone may do in the app.
alter table members add column position text not null default ''
  check (position in ('', 'Senior PM', 'PM', 'Assistant PM', 'Apprentice'));
