# Shack Built job app

Team sign-in, jobs with info, checklists and photos, and the weekly production meeting with history.

## Setup
1. Create a new Supabase project and run the files in `supabase/migrations/` in order in the SQL editor (or let the GitHub integration below do it).
2. Authentication settings: turn OFF "Allow new users to sign up". Add each person under Authentication > Users (auto-confirm).
3. Add their emails (lowercase) to the team list:
   `insert into members (email, name, role) values ('you@example.com', 'Your name', 'admin');`
4. Copy `.env.example` to `.env` and fill in the project URL and publishable key.
5. `npm install && npm run dev`. To host, import the folder into Vercel (framework: Vite) and set the same two variables.

## Supabase deploys from GitHub
In the Supabase project: Project Settings > Integrations > GitHub. Pick this repo, working directory `.`, branch `main`, and turn on "Deploy to production".

After that, a push to `main` applies new files in `supabase/migrations/` and deploys the functions listed in `supabase/config.toml`.
Make database changes by adding a new migration file; never edit one that has already run.

## Notifications
In-app and phone push notifications. See `docs/notifications.md`.

## Checklists
General checklists open from the Checklists button on the dashboard; each job has its own Checklists tab. Types (punch list, materials, safety and so on) are listed in `src/logic.ts`. New lists are shared with the team unless the box is unchecked, which keeps a list private to its author. Items take before and after photos, and optionally a team member, subcontractor and due date.

## JobTread
Open jobs are pulled from JobTread. See `docs/jobtread.md`.

## Forms
Each job has a Forms tab. Forms are defined in `src/forms.ts`; any item can take a note. A form is recorded only when saved with the Finish button, and a signed form is locked. Sending to JobTread is not built yet; `src/formPdf.ts` makes the PDF it will send.

## Team
Add people by name in Settings > Team; add an email and tap Invite when ready. The invite is a link you send yourself (no email service needed).

## Past meetings
Import old meeting PDFs into history. See `docs/import.md`.

## Task lines
A task (stored as kind `todo`) can be broken into lines (plumber, electrician, our crew). Each line has a subcontractor or crew, day, time window and note, and shows on the job schedule. It goes from not scheduled to scheduled to confirmed; changing the day, time or person needs confirming again. The task checks itself off when every line is confirmed.

## Team schedule
Admins on a computer or a sideways iPad get a Team tab under Schedule: everyone's day side by side, scrolling together. Items with no one from the team assigned don't appear there.
