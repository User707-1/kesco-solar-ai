# KESCO Solar AI v2 — Cloud Sync (Vercel + Supabase + Gemini 3.5)

- **Hidden Backend Gemini API**: `GEMINI_API_KEY` stays safely in Vercel Environment Variables (`/api/gemini.js`).
- **Mutual Cross-Device Sync**: Log in with the same email & password on laptop and phone. Extracted readings, bills, AND original PDF/photo files sync in real time via **Supabase Auth + Postgres + Storage + Realtime**.
- **Zero Duplicate Rows**: Enforced both in the UI and via Postgres `UNIQUE (user_id, month, consumer_id)`.

## 3-Step Setup
1. **Supabase** (free, no card required):
   - Create a project at https://supabase.com.
   - Open **SQL Editor**, paste all of `supabase-setup.sql`, and click **Run**.
   - Go to **Project Settings → API** and copy your **Project URL** and **anon public key**.
2. **GitHub**:
   - Upload all files from this folder to your GitHub repo.
3. **Vercel Environment Variables** (Settings → Environment Variables):
   - `GEMINI_API_KEY` = your Google AI Studio key
   - `GEMINI_MODEL` = `gemini-3.5-flash-lite`
   - `SUPABASE_URL` = your Supabase Project URL
   - `SUPABASE_ANON_KEY` = your Supabase anon public key
   - Redeploy!
