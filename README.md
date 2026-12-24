# Shack Built job app

Team sign-in, jobs with info, checklists and photos, and the weekly production meeting with history.

## Setup
1. Create a new Supabase project and run `supabase/schema.sql` in the SQL editor.
2. Authentication settings: turn OFF "Allow new users to sign up". Add each person under Authentication > Users (auto-confirm).
3. Add their emails (lowercase) to the team list:
   `insert into members (email, name, role) values ('you@example.com', 'Your name', 'admin');`
4. Copy `.env.example` to `.env` and fill in the project URL and publishable key.
5. `npm install && npm run dev`. To host, import the folder into Vercel (framework: Vite) and set the same two variables.

Deploy `supabase/functions/add-member` as an Edge Function named `add-member` so admins can add people from Settings.
