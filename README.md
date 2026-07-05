# KLTM Trading Journal — synced version

Same app as before, now with real accounts and cross-device sync via
Supabase (free tier: Postgres database + email/password auth).

## 1. Create your Supabase project (~2 min)

1. Go to https://supabase.com → sign up / log in → **New project**.
2. Pick any name and password (this is your database password, not your
   login — you won't need it again unless you connect other tools).
3. Wait ~1 minute for the project to spin up.

## 2. Set up the database table (~1 min)

1. In your new project, open **SQL Editor** (left sidebar) → **New query**.
2. Open `supabase-setup.sql` from this project, copy all of it, paste it in.
3. Click **Run**. This creates the table that stores your app data, and the
   security rules that keep each user's data private to them.

## 3. Get your API keys (~30 sec)

1. Go to **Project Settings → API** (left sidebar, gear icon).
2. Copy the **Project URL** and the **anon public** key.
3. Open `src/supabaseClient.js` in this project and paste them in:
   ```js
   const SUPABASE_URL = "https://your-project-ref.supabase.co";
   const SUPABASE_ANON_KEY = "your-anon-public-key";
   ```
   Both of these are safe to be public — Supabase's Row Level Security
   (set up by the SQL script) is what actually protects your data, not
   secrecy of this key.

## 4. Email confirmation (optional but recommended)

By default Supabase requires email confirmation before login works. If you
want to skip that for now (e.g. just testing solo):
- **Authentication → Providers → Email** → turn off "Confirm email".
Otherwise, when you sign up you'll get a confirmation email — click it,
then log in.

## 5. Deploy to Vercel or Netlify

Same as before:

**Vercel:** vercel.com → Add New → Project → drag this folder in (or connect
a GitHub repo). Build command `npm run build`, output directory `dist`.

**Netlify:** app.netlify.com → Add new site → Deploy manually → drag this
folder in. Build command `npm run build`, publish directory `dist`.

You'll get a live URL either way.

## 6. Install on your phone

1. Open your deployed URL in Safari (iPhone) or Chrome (Android).
2. Sign up with an email + password.
3. Tap Share (iPhone) or ⋮ menu (Android) → **Add to Home Screen**.
4. Log in on any other device the same way — same email/password, same
   data, synced automatically.

## Local development (optional)

```
npm install
npm run dev
```

## What syncs, what doesn't

- **Syncs:** checklist state, settings, journal entries, backtests, POIs,
  strategies — everything the app stores.
- **Screenshots** are stored as base64 text inside the same rows, so they
  sync too. Caveat: if you attach a lot of large annotated screenshots,
  you may eventually want to move image storage to Supabase Storage (a
  separate file-hosting feature) instead of stuffing them into the
  database as text — ask if you want that upgrade later.
- **No live price feed** — same as before. Calculator, Journal, Backtest,
  and POI Watch all take prices you enter manually.

## Security notes

- Passwords are handled entirely by Supabase Auth — this app never sees or
  stores your raw password.
- Row Level Security (from `supabase-setup.sql`) means even if someone got
  your anon key, they still can't read another user's rows — only their
  own logged-in session can.
- This is a personal tool, not audited for production/commercial use with
  other people's money-sensitive data. Reasonable for personal use.
