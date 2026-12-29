# SMART GYM — Intelligent Workout Tracker

**SMART GYM** is an offline-first personal workout tracker built for both **web/mobile browsers** and **Android** (via Capacitor 9). It remembers every set, rep, and weight you lift, adapts to any custom training split without forcing a 7-day calendar, calculates exact next-workout recommendations using an automatic **All Sets Together** progressive overload engine, and stores all data locally in a relational database with optional **Supabase PostgreSQL** cloud sync.

> **Download Android APK:** [Releases → Latest Android 16 APK](https://github.com/cartiace/Smart-Gym-Tracker/releases/latest)

---

## Table of Contents

- [What It Does](#what-it-does)
- [Key Features](#key-features)
- [How Progressive Overload Works](#how-progressive-overload-works)
- [How Training Splits & Flexible Rest Days Work](#how-training-splits--flexible-rest-days-work)
- [How to Use the App (Step-by-Step)](#how-to-use-the-app-step-by-step)
- [Installing on Android (APK)](#installing-on-android-apk)
- [Building & Installing on iOS (GitHub Actions)](#building--installing-on-ios-github-actions)
- [Data Backup, Restore & Excel Spreadsheet Export](#data-backup-restore--excel-spreadsheet-export)
- [Privacy, Offline Mode & Multi-Account Support](#privacy-offline-mode--multi-account-support)
- [Optional Supabase Cloud Sync](#optional-supabase-cloud-sync)
- [Running Locally (Development)](#running-locally-development)
- [Rebuilding the Android APK](#rebuilding-the-android-apk)
- [Project Architecture](#project-architecture)
- [Testing](#testing)
- [FAQ & Troubleshooting](#faq--troubleshooting)

---

## What It Does

Most gym loggers only record what you *already* did. SMART GYM closes the loop:

1. **You define your own split** — 3, 4, 5, 6, 7, or any number of workout and rest blocks.
2. **You log each set** with fast touch-friendly weight, rep, and checkmark controls.
3. **The progression engine evaluates your performance** automatically and independently for every exercise.
4. **Before your next session starts**, every exercise card tells you:
   - **Previous Performance** (what you lifted last time)
   - **Current Target** (what to hit today)
   - **Next Workout Recommendation** (live preview updating as you tick off sets, plus why it chose that target)
5. **Your cycle advances only when you complete a session** — never because a weekday changed.

---

## Key Features

### 1. Automatic Progressive Overload Engine
- Default rule: **All Sets Together**, `8–12` reps, `+2.5 kg` increment.
- Operates **independently per exercise** — Bench Press and Lateral Raises never share progression data.
- Live preview on every exercise card updates immediately as you complete or skip sets.
- Customizable per exercise: min reps, max reps, weight increment (e.g., `+5 kg` squat, `+1 kg` lateral raises), default sets, starting weight, and auto-progression on/off.
- **Manual overrides** let you deload or jump weights anytime without overwriting past workouts.
- **First-time weight inference:** If you add a new exercise without pre-setting a starting weight, SMART GYM infers your baseline from the actual weight you log instead of defaulting to `0 kg`.

### 2. Fully Customizable Splits & Session-Based Cycles
- Create unlimited named workout templates/splits.
- Add unlimited workout days or rest blocks — no 7-day restriction.
- Rename, reorder, duplicate, and delete blocks; add, reorder, or move exercises between blocks.
- Switch active splits without losing exercise history or progression data.
- Jump directly to any block with **`Set Next`** (useful if today is e.g. Lower day instead of Push on day one).
- Optional editable **Starter Blueprints** included (`PPLUL`, `PPL + Arms`, `PPL + Rest + Upper/Lower/Arms`) — copied into real editable rows with **zero fake workout history**.

### 3. Searchable Exercise Library (79 Built-In + Custom)
- Organized across all **11 muscle groups**:
  `Chest`, `Back`, `Shoulders`, `Biceps`, `Triceps`, `Forearms`, `Quadriceps`, `Hamstrings`, `Glutes`, `Calves`, `Abs and Core`
- Includes primary/secondary muscles, equipment type, description, and form instructions.
- Search by name, muscle group, or equipment; filter by muscle group or custom-only.
- Create, edit, and delete your own custom exercises (optional description, instructions, and image URL). Deleting a custom exercise never breaks historical workout snapshots.

### 4. Ultra-Fast Active Workout Screen
- Distraction-free live logger with large touch-friendly weight and rep inputs.
- One-tap set completion, add set, remove set, copy previous set values, skip set, and per-exercise notes.
- Add, remove, reorder, or skip exercises mid-workout.
- Different weights allowed on individual sets.
- Pause, resume, minimize (with a live resume bar), finish, or cancel with confirmation.
- **Instant autosave:** Every edit writes straight to IndexedDB so closing the app or refreshing the page never loses an unfinished workout.
- **Swap Exercise (Session-Only Default + Make Permanent):** Swap any exercise mid-workout (e.g., **Dumbbell Hammer Curl → Cable Hammer Curl**) with its own previous performance, weights, and progression. Swaps stay session-only by default so your split stays unchanged next time — or tap **`Make Permanent`** / **`Revert`** directly on the card badge.
- **Multiple Gyms (Dumbbell & Barbell Shared):** Add multiple gyms in **Profile → My Gyms** (e.g., `Main Gym`, `Office Gym`). **`Dumbbell`** and **`Barbell`** lifts share one unified progression & PR history across all gyms, while **machines, cables, Smith machines, and other equipment** track independently per gym. You can switch gyms before starting or by tapping the gym badge in the active workout header.

### 5. Integrated Non-Blocking Rest Timer
- Presets: `30s`, `60s`, `90s`, `120s`, custom duration, and `±15s` quick adjust.
- Start, pause, resume, skip, and reset without blocking set logging.
- Timestamp-based so it stays accurate even if you leave the app or lock your phone.
- Configurable default duration, optional auto-start on set completion, sound chime, and haptic vibration (`android.permission.VIBRATE` on Android).

### 6. Workout Completion Summary & Personal Records
- Shows total exercises completed, sets done, total reps, total volume, and duration.
- Automatically detects new Personal Records for:
  - **Max Weight** (heaviest single working set)
  - **Max Reps** (highest rep single working set)
  - **Estimated 1RM** (Epley formula)
  - **Max Exercise Volume** (highest session total weight × reps)
- Compares volume/reps against your previous session, lists next-workout recommendations, and previews the next block in your cycle.

### 7. Workout History with Safe Deletion
- Searchable and filterable by training block and date range (`All Time`, `Last 7/30/90 days`).
- Full immutable session detail snapshots — renaming blocks or changing splits never alters old logs.
- **Side-by-side workout comparison** (select any two sessions with `Compare`).
- **Delete Workout with rollback:** Delete any mistakenly logged Push/Pull/etc. session from History (card trash icon or inside the detail modal). Deletion atomically removes its sets, PRs, and progression entry, rolls affected exercise targets back to their prior state, and rolls back your cycle pointer if it was the latest session for that split.

### 8. Real-Data Analytics & Smart Insights
- Zero fabricated statistics — empty states stay empty until you record real workouts.
- Interactive **Recharts** visualizations with exercise and date-range selectors:
  - Weight & Estimated 1RM Progression
  - Reps Achieved per Session
  - Exercise Session Volume
  - Weekly Training Volume (8-week trend)
  - Monthly Workout Consistency (Workouts vs. Rest Days)
- Performance status badges: `improving`, `maintaining`, `declining`, `new_pr`.
- Data-backed insights on strength gains, added reps, weekly volume changes, possible plateaus (3+ identical sessions), declines, PRs, and 14-day consistency.

### 9. Settings, Units & Themes
- Switch between **Kilograms (`kg`)** and **Pounds (`lbs`)** anytime (canonical values stay stored precisely in `kg`).
- **Dark** (obsidian + electric lime default), **Light**, and **Auto (system)** themes.
- Configure default rep range, default weight increment, rest timer duration/auto-start, sound, and vibration.

---

## How Progressive Overload Works

SMART GYM uses the **All Sets Together** double-progression method (`src/lib/progression-engine.ts`).

### Default Settings
| Setting | Default |
|---|---|
| Method | All sets together |
| Minimum rep target (reset) | `8` reps |
| Maximum rep target (trigger) | `12` reps |
| Weight increment | `+2.5 kg` |
| Warm-up sets | Ignored for progression |

### Exact Progression Example (3 Prescribed Sets)
| Workout | Target | Actual Logged | Result | Next Recommendation |
|---|---|---|---|---|
| 1 | `40 kg — 8 / 8 / 8` | `40 kg — 8 / 8 / 8` | All sets hit 8 | `40 kg — 9 / 9 / 9` |
| 2 | `40 kg — 9 / 9 / 9` | `40 kg — 9 / 9 / 9` | All sets hit 9 | `40 kg — 10 / 10 / 10` |
| 3 | `40 kg — 10 / 10 / 10` | `40 kg — 10 / 10 / 10` | All sets hit 10 | `40 kg — 11 / 11 / 11` |
| 4 | `40 kg — 11 / 11 / 11` | `40 kg — 11 / 11 / 11` | All sets hit 11 | `40 kg — 12 / 12 / 12` |
| 5 | `40 kg — 12 / 12 / 12` | `40 kg — 12 / 12 / 12` | **All sets hit 12 — cycle complete!** | **`42.5 kg — 8 / 8 / 8`** |
| 6 | `42.5 kg — 8 / 8 / 8` | *(next session)* | New weight baseline | Continues upward |

### When a Set Is Missed, Skipped, or Lower Weight
- Target `40 kg — 10 / 10 / 10`, actual `40 kg — 10 / 10 / 8` → **Hold:** recommends `40 kg — 10 / 10 / 10`.
- Target `40 kg — 12 / 12 / 12`, actual `40 kg — 12 / 12 / 11` → **Hold:** weight does **not** increase until every prescribed set hits 12.
- Only 2 of 3 prescribed sets completed (3rd unchecked or skipped) → **Hold:** repeats the current target.
- Set 3 done at `37.5 kg` instead of `40 kg` → **Hold:** every prescribed set must meet both target weight and target reps.
- Skipping an entire exercise leaves its target unchanged and does not log a failure.

---

## How Training Splits & Flexible Rest Days Work

- **Session-based cycling:** Your next block advances only when you finish a workout or rest block — never based on Monday–Sunday weekdays.
- **Starting mid-split on day 1:** If your split starts on `Push` but today is `Lower`, go to **Workouts → Splits & Cycles**, find **Lower**, and tap **`Set Next`** (or tap **`Start`** directly). After completing `Lower`, the cycle wraps automatically to the next block.
- **5 workouts + 2 rest days per week:**
  - The workout streak allows up to **2 consecutive unlogged rest days** (e.g., taking **Saturday & Sunday** off between Friday and Monday keeps your streak alive).
  - If you are busy on **Tuesday** and go on **Saturday** instead, your cycle stays on your queued block and your streak remains intact.
- **Scheduled Rest Day blocks:** Add a block with type **`Rest Day`** inside your split. When reached, Home shows a **Rest & Recovery** card with **`Complete Rest Day`**.
- **Unscheduled Rest Day button:** On Home, tap **`Rest Day`** next to **`Quick Log`** to log a flexible recovery day in History & Monthly Consistency **without advancing your workout cycle**. Logged rest days bridge breaks without inflating your workout streak count.

---

## How to Use the App (Step-by-Step)

### Navigation
- **Mobile:** Bottom tab bar with **Home**, **Workouts**, **History**, **Analytics**, and **Profile**.
- **Desktop:** Left sidebar with the same 5 tabs plus a direct **Exercise Library** link and live workout resume pill.

### First-Time Setup
1. **Open the app:** It starts directly in a private local device profile with zero setup walls (you can create password-protected local accounts or connect Supabase anytime from **Profile**).
2. **Create your split:** Go to **Workouts → Splits & Cycles**. Tap **`New Split`** to build from scratch, or tap **`Starter Blueprints`** to copy an editable template (`PPLUL`, `PPL + Arms`, or `PPL + Rest + Upper/Lower/Arms`).
3. **Customize blocks & exercises:** Add workout or rest blocks, reorder/rename/duplicate them, add exercises from the library, set target sets, and optionally configure starting weight and progression rules (`Sliders` icon).
4. **Pick your starting block (optional):** If you aren't starting on block 1, tap **`Set Next`** on today's block.

### Logging a Workout
1. On **Home**, tap **`START WORKOUT`** (or **`Quick Log`** for an empty ad-hoc session).
2. For each exercise, enter your weight and reps and tap the checkmark on each completed set.
3. Watch the live recommendation badge update (`Next: ...`) and use the floating **Rest Timer** bar at the bottom as needed.
4. When done, tap **`Finish` → `Complete & Save`**. Review your stats, new PRs, progression updates, and next block in the summary modal.

### Reviewing Progress & Managing Data
- **History:** Tap any workout to view full set details, select two workouts to **`Compare`**, or tap the **Trash icon** / **`Delete Workout`** to remove a session with automatic rollback.
- **Analytics:** Pick an exercise and date range to view weight/1RM, reps, volume, weekly volume, monthly consistency, PRs, and real insights.
- **Exercise Detail:** Tap any exercise name anywhere (library, split, active workout, history, or analytics) to see its dedicated history, PRs, progression decision log, charts, and rules/manual override modal.

---

## Installing on Android (APK)

1. Download **`SMART-GYM-Android16.apk`** from the [latest GitHub Release](https://github.com/cartiace/Smart-Gym-Tracker/releases/latest).
2. Open the downloaded file via your phone's **Files** app.
3. Allow **Install unknown apps** for your file manager/browser if prompted, then tap **Install**.
   *(Because this is a local debug-signed APK not distributed through the Play Store, Google Play Protect may ask you to tap **More details → Install anyway**.)*
4. Launch **SMART GYM** from your home screen or app drawer.

**Updating to a newer APK:** Install the new APK directly over the existing version (`com.smartgym.tracker`) — Android upgrades it in place and preserves all saved splits, workouts, and progression history.

---

## Building & Installing on iOS (GitHub Actions)

SMART GYM includes a ready-to-run Capacitor 9 iOS project (`ios/`, pure Swift Package Manager) and a free macOS CI workflow ([`.github/workflows/build-ios.yml`](.github/workflows/build-ios.yml)) that builds an **unsigned `.ipa`** automatically on GitHub's `macos-latest` runners.

### 1. Trigger a Build
- **Manual run:** Open the **Actions** tab on GitHub → select **`Build iOS App (Unsigned IPA)`** → click **`Run workflow`**.
- **Automatic on releases:** Pushing any version tag (`v*`) automatically builds `SMART-GYM-iOS-unsigned.ipa` and attaches it to that GitHub Release.

### 2. Download the `.ipa`
- From the completed workflow run, download the **`SMART-GYM-iOS-unsigned`** artifact (unzip to get `SMART-GYM-iOS-unsigned.ipa`), or download it directly from a tagged Release.

### 3. Install on an iPhone
Because Apple requires code signing for every iOS device:
- **Free Apple ID (no Mac required):** Sideload `SMART-GYM-iOS-unsigned.ipa` from Windows/Mac using **Sideloadly** or **AltStore** (free Apple IDs expire every **7 days** and re-sign automatically with AltServer / manually with Sideloadly).
- **Paid Apple Developer Program (\$99/year):** Re-sign and upload via Xcode / TestFlight (or add signing secrets to GitHub Actions).

> **Note:** On iOS WebKit, `navigator.vibrate` is not supported in browser/WebView — rest timer chimes work when unmuted.

---

## Data Backup, Restore & Excel Spreadsheet Export

Open **Profile → Data Backup & Export**:

| Option | Format | What It Contains |
|---|---|---|
| **Export Spreadsheet (`.xlsx`)** | Excel / Google Sheets workbook | **9 formatted, auto-sized sheets:** `Summary`, `Gyms`, `Workouts`, `Sets Log`, `Progression Rules`, `Progression History`, `Personal Records`, `Splits & Blocks`, `Custom Exercises` |
| **Export Full Backup (JSON)** | `.json` | Complete restorable database snapshot of all splits, blocks, custom exercises, progression rules, sessions, sets, progression history, PRs, and preferences |
| **Export History (CSV)** | `.csv` | Flat set-by-set history table for quick filtering or scripting |
| **Restore Backup** | `.json` import | Validated with Zod — restores your full data cleanly inside a single IndexedDB transaction |

- **On Android:** Exports use `@capacitor/filesystem` and `@capacitor/share` to open the native **Android Share Sheet**, letting you save directly to Files, Google Drive, Google Sheets, Excel, or send via messaging/email.
- **On Web browsers:** Exports download directly via the browser.

> The `xlsx` library is dynamically imported (`lazy chunk`) so it adds zero overhead to app startup.

---

## Privacy, Offline Mode & Multi-Account Support

- **100% offline-first:** All core features — splits, exercise library, workout logging, rest timer, progression engine, history, analytics, PRs, and exports — work completely without internet.
- **Local account isolation:** Every database table is scoped by `user_id`. You can stay on the default device profile or sign out from **Profile** to create/switch between multiple password-protected local accounts (salted PBKDF2-SHA256 hashing via Web Crypto API).
- **No tracking, no fake data:** Nothing leaves your device unless you explicitly export a file or enable Supabase Cloud Sync.

---

## Optional Supabase Cloud Sync

If you want multi-device cloud backup/sync backed by PostgreSQL:

1. Create a free [Supabase](https://supabase.com) project.
2. Open the **SQL Editor** in Supabase and run [`supabase/migrations/0001_initial_schema.sql`](supabase/migrations/0001_initial_schema.sql) followed by [`supabase/migrations/0002_gyms_and_swaps.sql`](supabase/migrations/0002_gyms_and_swaps.sql).
   These create all 13 relational tables (including `gyms`), per-gym progression scoping, swap snapshots, indexes, `updated_at` triggers, auto-profile signup trigger, and strict **Row Level Security (RLS)** policies (`auth.uid() = user_id` on every table).
3. Copy `.env.example` to `.env` and fill in your public project values:
   ```env
   VITE_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
   VITE_SUPABASE_ANON_KEY=YOUR_ANON_KEY
   ```
   *(Never commit `.env` or put a `service_role` key in client code.)*
4. Restart `npm run dev` (or rebuild the APK with those env vars set).
5. In **Profile**, sign out and choose the **Cloud Sync** tab to sign up/sign in. Once connected, use **Push to Supabase** and **Pull from Supabase** anytime.

---

## Running Locally (Development)

### Prerequisites
- Node.js `20+` (built/tested on Node `v24.13.0`)
- npm `10+`

### Commands
```bash
# Install dependencies
npm install

# Start Vite dev server (default: http://localhost:5173)
npm run dev

# TypeScript check
npm run typecheck

# Run automated test suite (Vitest)
npm test

# Production web build (outputs to dist/)
npm run build

# Build web app and sync into Capacitor Android project
npm run cap:sync
```

---

## Rebuilding the Android APK

The native Android project lives in `android/` (Capacitor 9.2.1, `minSdkVersion 26`, `targetSdkVersion 36`, `compileSdkVersion 37`).

### Prerequisites
- **JDK 21** (`JAVA_HOME`)
- **Android SDK** (`ANDROID_HOME`) with `platform-tools`, `platforms/android-36`, `platforms/android-37.0`, `build-tools/36.0.0`, and `build-tools/37.0.0`
- `android/local.properties` pointing to your SDK (gitignored):
  ```properties
  sdk.dir=C:/path/to/your/Android/Sdk
  ```

### Build Steps (Windows PowerShell)
```powershell
npm run cap:sync
$env:JAVA_HOME = "C:\path\to\jdk-21"
$env:ANDROID_HOME = "C:\path\to\Android\Sdk"
cd android
.\gradlew.bat assembleDebug
```
The signed debug APK is written to:
`android\app\build\outputs\apk\debug\app-debug.apk`

> Before publishing a Play Store release, configure a private release keystore (never commit `.jks` / `.keystore` files) and run `assembleRelease` or `bundleRelease`.

---

## Project Architecture

```text
├── android/                          # Capacitor 9 Android native project (Android 16 / API 36)
│   └── app/src/main/java/.../        # MainActivity (SplashScreen, dark EdgeToEdge, NoActionBar)
├── supabase/
│   └── migrations/
│       └── 0001_initial_schema.sql   # PostgreSQL schema, indexes, triggers & RLS policies
├── src/
│   ├── components/
│   │   ├── analytics/Charts.tsx      # Interactive Recharts visualizations
│   │   ├── layout/                   # AppShell (sidebar / bottom nav) & floating RestTimerBar
│   │   ├── ui/primitives.tsx         # Accessible dark/light UI components & portal Modals
│   │   └── workout/                  # ExerciseCard, ExercisePickerModal, Settings & Summary modals
│   ├── data/
│   │   ├── seed-exercises.ts         # 79 built-in exercises across 11 muscle groups (incl. Cable Hammer Curl)
│   │   └── starter-blueprints.ts     # Optional editable split blueprints
│   ├── db/
│   │   ├── database.ts               # Dexie.js IndexedDB schema v2 (13 relational tables, auto-migrates v1 -> v2)
│   │   └── repository.ts             # Transactional CRUD, gyms, swaps, completion, rollback delete, exports & sync
│   ├── lib/
│   │   ├── gym-scope.ts              # Shared scope rule (Dumbbell/Barbell shared; all others per gym)
│   │   ├── progression-engine.ts     # Pure All-Sets-Together progressive overload engine
│   │   ├── cycle-engine.ts           # Session-based arbitrary-length cycle resolver
│   │   ├── analytics-engine.ts       # PR detection, Epley 1RM, streaks, trends & real insights
│   │   ├── export-file.ts            # Web download & native Android Filesystem + Share helper
│   │   ├── crypto.ts                 # Web Crypto PBKDF2-SHA256 salted password hashing
│   │   ├── validation.ts             # Zod schemas for forms & backup import validation
│   │   ├── supabase.ts               # Optional Supabase client initializer
│   │   └── utils.ts                  # Unit conversion (kg/lbs), formatting & helpers
│   ├── pages/                        # Home, Workouts, Library, Exercise Detail, Active Workout, History, Analytics, Profile, Auth
│   ├── store/                        # Zustand stores (auth, app cache/navigation, rest timer)
│   ├── tests/                        # Vitest suites (progression, cycle, analytics, IndexedDB)
│   └── types/domain.ts               # Shared TypeScript interfaces & enums
└── capacitor.config.ts               # Capacitor config (appId, dark SystemBars, native insets)
```

### Tech Stack
- **Frontend:** React 19, TypeScript, Tailwind CSS v4, Lucide Icons, Recharts, Zod, Zustand
- **Local DB:** Dexie.js (IndexedDB)
- **Spreadsheets:** SheetJS (`xlsx`, lazy-loaded write-only)
- **Mobile Runtime:** Capacitor 9 (`@capacitor/core`, `@capacitor/android`, `@capacitor/filesystem`, `@capacitor/share`)
- **Cloud Backend (Optional):** Supabase (`@supabase/supabase-js`, PostgreSQL + RLS)
- **Testing & Build:** Vite 8, Vitest, `fake-indexeddb`

---

## Testing

```bash
npm test
```

The automated test suite (**21 tests across 4 files**) verifies:
- **`progression-engine.test.ts` (9 tests):** Exact `40 kg: 8 → 9 → 10 → 11 → 12 → 42.5 kg × 8` sequence, failed-set hold (`10/10/8 → hold`), partial max-rep hold (`12/12/11`), skipped/incomplete sets, under-weight sets, custom increments (`5 kg`, `1 kg`), warm-up ignoring, disabled progression, live previews, and first-time baseline weight inference (`35 kg — 7/7/6`).
- **`cycle-engine.test.ts` (3 tests):** 5-block PPLUL wraparound, 4-block PPL+Arms, 7-block cycle with rest day, and non-weekday cursor resolution.
- **`analytics-engine.test.ts` (4 tests):** PR detection (`max_weight`, `max_reps`, `estimated_1rm`, `max_volume`), zero fabricated stats, improving trends & real insights, and flexible **5-on/2-off** + logged rest day streak logic.
- **`repository.test.ts` (5 tests):** Full IndexedDB integration (PPLUL W1→W6, independent exercise progression, active session recovery, manual override, switching/deleting splits preserving history, multi-account isolation, JSON backup export/restore including `v1 → v2` compatibility, CSV export, 9-sheet `.xlsx` export, first-time non-`0 kg` baseline, workout history deletion rollback, session-only/revert/permanent exercise swap, and multi-gym isolation with shared Dumbbell/Barbell progression).

---

## FAQ & Troubleshooting

- **Why didn't my weight go up when I hit 12 reps on Set 1?**
  SMART GYM uses **All Sets Together** progression — weight increases only when **every** prescribed completed working set hits the max rep target (`12` by default) at or above the target weight.
- **What if I skip a day or train on a different day of the week?**
  Nothing breaks. Your cycle only advances when you complete a workout or rest block, and your workout streak automatically allows 2 consecutive off-days per cycle (e.g., Sat & Sun off).
- **Will switching or deleting a split erase my workout history?**
  No. Historical sessions store immutable snapshots, and progression settings live independently per exercise.
- **I logged the wrong workout by mistake — how do I remove it?**
  Open **History**, tap the **Trash** icon on the workout (or open it and tap **`Delete Workout`**). Its sets, PRs, and progression updates are rolled back cleanly.
- **Where are my exported `.xlsx` / `.json` / `.csv` files on Android?**
  Tap any export button in **Profile → Data Backup & Export** to open the Android Share Sheet, then choose **Save to Files**, **Google Drive**, **Google Sheets**, or **Excel**.
