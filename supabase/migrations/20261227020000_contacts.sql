-- Contact names are the app's own, so a JobTread sync never overwrites them.
-- A null contact_name means nobody has edited it, and the app shows the client name instead.
begin;
alter table jobs add column contact_name text;
alter table jobs add column contact_name_2 text not null default '';
commit;
