# JD's Competition Intelligence

A clean, editorial-style college competition intelligence platform built with a **pure HTML5, CSS3, and Vanilla JavaScript frontend** (`frontend/`) and a **separate plain-JavaScript Next.js API backend** (`backend/`), backed by **Supabase**, **OpenRouter**, and **Google Apps Script**.

---

## Project Structure

```text
├── frontend/                  # Pure HTML5, CSS3 & Vanilla JS (static site)
│   ├── index.html             # Home Dashboard
│   ├── pages/
│   │   ├── explore.html       # Explore Competitions
│   │   ├── recommendations.html
│   │   ├── calendar.html      # Month-wise Calendar
│   │   ├── winners.html       # Winners Directory
│   │   ├── assistant.html     # OpenRouter AI Assistant
│   │   ├── profile.html       # Profile, Preferences & Saved
│   │   └── login.html         # Student Sign In / Register
│   ├── css/                   # variables.css, style.css, components.css, responsive.css
│   └── js/                    # Modular Vanilla JS (config, auth, api, navigation, etc.)
├── backend/                   # Separate server-side API layer (plain JS, no TypeScript)
│   ├── src/app/api/           # REST & streaming endpoints
│   ├── src/lib/               # Supabase, OpenRouter, scoring & status utilities
│   ├── next.config.mjs        # CORS headers for static frontend
│   └── package.json
├── supabase/migrations/
│   └── 001_initial_schema.sql # Exact competitions, winners, user tables & RLS
├── google-apps-script/
│   └── ingestion.gs           # Google Sheets + COE Gmail scheduled ingestion
├── .env.example
└── package.json
```

---

## Step 1: Set Up the Supabase Database & Authentication

1. Go to [supabase.com](https://supabase.com) and create a new project.
2. Open **SQL Editor** in your Supabase dashboard, paste the entire contents of `supabase/migrations/001_initial_schema.sql`, and click **Run**.
   - This creates `public.competitions` (exact 13-column schema), `public.winners`, `user_profiles`, `user_preferences`, `saved_competitions`, `chat_sessions`, `chat_messages`, and all Row Level Security (RLS) policies.
3. Go to **Authentication → Providers → Email** and ensure **Email** is enabled.
4. Go to **Project Settings → API** and copy:
   - **Project URL** (`SUPABASE_URL`)
   - **anon / public key** (`SUPABASE_ANON_KEY`)
   - **service_role key** (`SUPABASE_SERVICE_ROLE_KEY` — keep secret, backend only!)

---

## Step 2: Configure API Keys & Environment Variables

### Backend (`backend/.env.local`)
1. Copy `.env.example` to `backend/.env.local`.
2. Fill in:
   - `NEXT_PUBLIC_SUPABASE_URL` = your Supabase Project URL
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY` = your Supabase `anon` key
   - `SUPABASE_SERVICE_ROLE_KEY` = your Supabase `service_role` key
   - `OPENROUTER_API_KEY` = your key from [openrouter.ai/keys](https://openrouter.ai/keys)
   - `INGEST_API_SECRET` = any strong random string (e.g. generated with `openssl rand -hex 32`)
   - `ALLOWED_ORIGIN` = `http://localhost:3000` locally (or your Vercel frontend URL in production)

### Frontend (`frontend/js/config.js`)
Open `frontend/js/config.js` and set:
```js
window.NEXUS_CONFIG = {
  API_BASE_URL: "http://localhost:3001", // Change to your deployed backend URL in production
  SUPABASE_URL: "https://your-project-id.supabase.co",
  SUPABASE_ANON_KEY: "your-supabase-anon-key",
};
```
> Note: Only the public `SUPABASE_URL` and `SUPABASE_ANON_KEY` go in `frontend/js/config.js`. `OPENROUTER_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, and `INGEST_API_SECRET` stay strictly on the server.

---

## Step 3: Run Locally

1. Install backend dependencies and start the API server (port `3001`):
   ```bash
   cd backend
   npm install
   npm run dev
   ```
2. In a second terminal, serve the static `frontend/` folder (port `3000`):
   ```bash
   npx serve frontend -l 3000
   ```
3. Open `http://localhost:3000` in your browser.

---

## Step 4: Configure Google Apps Script Automation

1. Open [script.google.com](https://script.google.com) and create a new project.
2. Paste `google-apps-script/ingestion.gs`.
3. Inspect your college's authorized Google Sheet and update `CONFIG.COMPETITIONS_SHEET` and `CONFIG.WINNERS_SHEET` in `ingestion.gs` to match your exact tab names and column headers.
4. In **Project Settings → Script Properties**, add:
   - `NEXUS_BACKEND_URL` (e.g. `https://your-backend.vercel.app`)
   - `NEXUS_INGEST_SECRET` (must match `INGEST_API_SECRET`)
   - `SPREADSHEET_ID` (your authorized Google Sheet ID)
5. Add a time-driven trigger for `runScheduledSync`.

---

## Step 5: Deploy to Vercel (Two Clean Projects from One Repo)

1. Push this repository to GitHub.
2. **Deploy Backend API**:
   - Create a Vercel project pointing to this repo with **Root Directory** = `backend`.
   - Add all environment variables from `.env.example` in **Vercel → Settings → Environment Variables**.
   - Deploy and copy the backend URL (e.g. `https://nexuscoe-api.vercel.app`).
3. **Deploy Static Frontend**:
   - Update `API_BASE_URL` in `frontend/js/config.js` to your deployed backend URL, and commit/push.
   - Create a second Vercel project pointing to this repo with **Root Directory** = `frontend` and **Framework Preset** = `Other` (no build command).
   - Update `ALLOWED_ORIGIN` in the backend Vercel project to your frontend URL (e.g. `https://nexuscoe.vercel.app`) and redeploy the backend.
   - Add your frontend URL to **Supabase → Authentication → URL Configuration → Redirect URLs**.
