# Notifications

## How it works
1. **Source:** a database trigger on `tasks` writes a `notifications` row when someone is assigned, or their date changes. It fires no matter which screen made the change. You aren't notified about your own changes, and an outdated unread notice is replaced.
2. **In the app (live now):** each person sees only their own notices, on the dashboard, and marks them read.
3. **Email (built, switched off):** `send-notifications` sends unread, unsent rows through Resend and stamps `emailed_at`.

## Turning email on
1. Create a Resend account and verify the sending domain.
2. Set the function secrets: `RESEND_API_KEY`, `NOTIFY_FROM`, `APP_URL`, `CRON_SECRET` (a long random string).
3. `send-notifications` deploys with the other functions on a push to `main`. It refuses any request without the `x-cron-secret` header.
4. In Supabase, add a Cron job every 5 minutes that sends an HTTP POST to the function with that header.

Members added only for attendance have an email on file and would receive email too.

## Next steps (not built)
- "Due tomorrow" and overdue reminders (a second cron job that inserts rows).
- Phone push: add a `push_subscriptions` table and send from the same function.
- Text messages: needs a phone number per member and a provider such as Twilio.
- Per-person preferences for which channels to use.
