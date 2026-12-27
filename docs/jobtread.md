# JobTread sync

One-way: the app reads open jobs (not closed) and vendor names from JobTread. It never writes to JobTread.

## Turn it on
1. In JobTread: Settings > Integrations > API > Grants. Create a grant and copy the key (shown once).
2. In Supabase: Edge Functions > Secrets. Add `JOBTREAD_GRANT_KEY`. Don't put it in the repo or `.env`.
3. In the app, as an admin: Jobs > Sync from JobTread.

It then syncs hourly, which also keeps the key from expiring (JobTread expires keys unused for 3 months).

## Rules
- JobTread owns job name, number, client and address. Contact names (which start as the JobTread client name), PM, status, dates, notes, tasks and photos stay in the app.
- A job typed in by hand is matched to JobTread only if exactly one job on each side has that name.
- A job closed in JobTread is marked complete, never deleted.
- If the key covers more than one organization, also add `JOBTREAD_ORG_ID`; the error message lists the IDs.

Not yet tested against a live JobTread account: check the first sync.
