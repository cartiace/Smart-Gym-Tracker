# SMART GYM — Intelligent Workout Tracker

A complete, production-quality, offline-first workout tracking application with an automatic **All Sets Together** progressive overload engine, fully customizable non-7-day training splits, searchable exercise library, fast mobile-first active workout logging, non-blocking rest timer, real-data analytics, personal records, backup/restore, and optional Supabase PostgreSQL sync.

## Quick Start

```bash
npm install
npm run dev
```

Build & typecheck:

```bash
npm run build
```

Run automated test suite:

```bash
npm test
```

## Architecture

- **Frontend:** React 19, TypeScript, Tailwind CSS v4, Lucide Icons, Recharts, Zod, Zustand
- **Local Relational Database (Offline-First):** IndexedDB via Dexie.js (`src/db/database.ts`, `src/db/repository.ts`) mirroring all 12 normalized relational entities with strict `user_id` isolation and immutable completed workout snapshots.
- **Cloud Backend (Optional):** Supabase PostgreSQL migration (`supabase/migrations/0001_initial_schema.sql`) with Row Level Security (RLS) policies, indexes, `updated_at` triggers, and sync adapter (`pushBackupToSupabase` / `pullBackupFromSupabase`).

### Enabling Supabase Cloud Sync

1. Create a Supabase project and run `supabase/migrations/0001_initial_schema.sql` in the SQL Editor.
2. Copy `.env.example` to `.env` and populate:
   ```env
   VITE_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
   VITE_SUPABASE_ANON_KEY=YOUR_ANON_KEY
   ```
3. Restart `npm run dev`. Sign out from Profile to switch to the **Cloud Sync** tab and sign in / sign up.

## Progressive Overload Engine

Implemented as a pure deterministic module (`src/lib/progression-engine.ts`):
- **Default rule:** All sets together, `8–12` reps, `+2.5 kg` increment.
- **Rep progression:** Every prescribed completed working set meeting target weight & target reps advances the rep target by `+1`.
- **Weight progression:** Weight increases only after **every** prescribed set hits `maxReps` (`12`). Rep target then resets to `minReps` (`8`).
- **Hold on miss:** Any failed, under-weighted, incomplete, or skipped prescribed set repeats the current target.
- **Independent per exercise:** Changing order, moving exercises between blocks, or switching/deleting splits never resets progression or erases history.
