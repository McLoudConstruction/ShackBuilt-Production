-- One-way job sync from JobTread. Nothing here writes back to JobTread.
alter table jobs add column jobtread_id text unique;
alter table jobs add column jobtread_number text not null default '';
alter table jobs add column jobtread_closed boolean not null default false;
alter table jobs add column jobtread_synced_at timestamptz;

grant select, insert, update on jobs to service_role;

-- Hourly pull. Reuses the cron secret and project address already stored for push notifications.
-- The function does nothing until the JOBTREAD_GRANT_KEY secret is set.
do $do$ begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_net;
    create extension if not exists pg_cron;
    perform cron.schedule('jobtread-sync', '17 * * * *', $job$
      select net.http_post(url := replace(c.function_url, '/send-push', '/jobtread-sync'),
        headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', c.cron_secret),
        body := '{}'::jsonb)
      from public.push_config c
    $job$);
  end if;
end $do$;
