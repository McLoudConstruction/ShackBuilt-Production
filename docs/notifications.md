# Notifications

## How it works
1. A database trigger on `tasks` writes a `notifications` row when someone is assigned or their date changes. You aren't notified about your own changes.
2. **In the app:** each person sees their own notices on the dashboard.
3. **Phone push:** a database cron job calls the `send-push` function every minute while something is waiting. It sends to each device that person turned on. Expect a delay of one to two minutes.

Nothing needs configuring: the push keys are generated on first use and kept in `push_config`, which only the server can read.
`push_config.function_url` holds this project's function address; change it if the app moves to another Supabase project.

## Rescheduled and checked off
Nothing is sent about a private task, and nobody is told about their own change.
These go to everyone whose position is PM or Senior PM (Settings > Team). If nobody has either, they go to admins.

- Someone who isn't a PM or Senior PM moves a scheduled task: in app and phone.
- Task checked off: in app only.
- Everything under one old checklist heading finished: in app and phone.

Tapping a notification opens the task.

## Reminders
Anyone can send one from a task to one teammate. In app only; private tasks can't be shared this way.

## Turning it on (each person, each device)
- **iPhone or iPad (iOS 16.4+):** open the app in Safari, Share, **Add to Home Screen**, open it from that icon, then Settings > Turn on notifications.
- **Android or computer:** Settings > Turn on notifications.

Use **Send a test** to check a device. Signing out turns notifications off on that device.

## Not built yet
"Due tomorrow" and overdue reminders, and per-person preferences.
