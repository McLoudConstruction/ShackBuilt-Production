-- Phone push notifications replace the email sender.
alter table notifications rename column emailed_at to pushed_at;

-- One row per device that turned notifications on.
create table push_subscriptions (
  endpoint text primary key check (endpoint ~ '^https://(fcm\.googleapis\.com|([a-z0-9-]+\.)*push\.services\.mozilla\.com|([a-z0-9-]+\.)*push\.apple\.com|([a-z0-9-]+\.)*notify\.windows\.com)/'),
  member_email text not null references members(email) on update cascade on delete cascade,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);
create index on push_subscriptions (member_email);

-- Server-only settings. The push keys are filled in by the send-push function on first use.
create table push_config (
  id int primary key default 1 check (id = 1),
  vapid_public text,
  vapid_private text,
  cron_secret text not null default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  function_url text not null
);
insert into push_config (function_url) values ('https://spwarturoasiiqpalxsq.supabase.co/functions/v1/send-push');

alter table push_subscriptions enable row level security;
alter table push_config enable row level security;
revoke all on push_subscriptions, push_config from anon, authenticated;
grant select, delete on push_subscriptions to authenticated;
create policy push_own_read on push_subscriptions for select to authenticated using (is_member() and member_email = my_email());
create policy push_own_delete on push_subscriptions for delete to authenticated using (member_email = my_email());
grant select, delete on push_subscriptions to service_role;
grant select, update on push_config to service_role;
grant select on members to service_role;

-- A function, so a shared phone moves to whoever signed in last.
create or replace function save_push_subscription(p_endpoint text, p_p256dh text, p_auth text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_member() then raise exception 'Not on the team list.'; end if;
  insert into public.push_subscriptions (endpoint, member_email, p256dh, auth)
  values (p_endpoint, public.my_email(), p_p256dh, p_auth)
  on conflict (endpoint) do update set member_email = excluded.member_email, p256dh = excluded.p256dh, auth = excluded.auth;
end $$;
revoke execute on function save_push_subscription(text, text, text) from public, anon;
grant execute on function save_push_subscription(text, text, text) to authenticated;

-- Every minute, wake the sender only if something is waiting. Skipped where these extensions don't exist.
do $do$ begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_net;
    create extension if not exists pg_cron;
    perform cron.schedule('send-push', '* * * * *', $job$
      select net.http_post(url := c.function_url,
        headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', c.cron_secret),
        body := '{}'::jsonb)
      from public.push_config c
      where exists (select 1 from public.notifications n
        where n.pushed_at is null and n.read_at is null and n.created_at > now() - interval '1 day')
    $job$);
  end if;
end $do$;
