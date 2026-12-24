# BlockLog

**BlockLog** is a full-stack personal productivity, habit, and telemetry tracking app designed for fast daily logging across desktop and Android. It pairs a dark-theme React dashboard with a TypeScript/Express/Prisma backend, automated Android sensor syncing via **MacroDroid**, and a lightweight in-app analytics engine.

---

## Key Features

- **Habit Matrix & Task Tracking:** Log daily habits and manage tasks with clean status indicators and responsive layouts for both laptop and phone.
- **Trend Dashboards:** Interactive charts for **Weight**, **Steps**, and **Screen Time** (`30D / 90D / ALL`) with goal lines, rolling averages, and defensive guards against empty, zero, or invalid values.
- **Smart Insights & Lightweight ML (`InsightsPanel`):** Pure TypeScript analytics service (`GET /api/insights/weekly`) that computes from real user data with no external API key required:
  - **7 / 30 / 90-day** habit consistency rates and rolling averages.
  - **Anomaly detection** comparing screen time and steps against a 14-day baseline.
  - **Pearson correlations** between screen time / steps and habit completion rates.
  - **Streak-risk scoring (0–100)** per habit based on recent miss rate, day-of-week patterns, and momentum.
- **Instant Silent Foreground Sync:** Automatically refetches dashboard metrics on window `focus`, `visibilitychange`, and a 15-second polling interval *only* while the tab is visible—without spinner flicker or resetting values to `0`.
- **Automated Android Telemetry (MacroDroid):** Ingests daily screen time and step counts directly from Android via authenticated `POST` endpoints (`x-api-key` + Zod validation).
- **Native Android App via Capacitor:** Wraps the live Vercel deployment (`server.url`) for instant over-the-air updates without rebuilding the APK, launching directly into the animated dark-theme `SplashOverlay` without a static PNG splash screen.
- **UTC-Safe Date Handling:** Preserves `YYYY-MM-DD` date keys across ingestion, storage, queries, and chart labels to prevent day-shifting across timezones.
- **Custom Dark UI:** Minimal dark theme featuring a slim, emerald-accent custom scrollbar and balanced desktop/mobile trend grids.

---

## Tech Stack

| Layer | Technologies |
| --- | --- |
| **Frontend** | React, TypeScript, Vite, CSS |
| **Mobile Wrapper** | Capacitor (Android) pointing to live Vercel URL |
| **Backend** | Node.js, Express, TypeScript, Zod, Prisma |
| **Automation** | MacroDroid (Android screen-time & step sync) |
| **Hosting** | Vercel (client) · Render (API & database) |

---

## Project Structure

```text
BlockLog/
├── client/
│   ├── android/                 # Capacitor Android project
│   ├── capacitor.config.ts      # Live Vercel server.url configuration
│   └── src/
│       ├── components/
│       │   ├── HabitMatrix.tsx
│       │   ├── InsightsPanel.tsx
│       │   ├── ScreenTimeTrend.tsx
│       │   ├── SplashOverlay.tsx
│       │   └── TrendChart.tsx
│       ├── App.tsx              # Silent foreground sync & dashboard layout
│       ├── main.tsx
│       └── index.css            # Dark theme, responsive grid & custom scrollbar
└── server/
    └── src/
        ├── routes/
        │   ├── ingest.ts        # x-api-key MacroDroid ingestion endpoints
        │   ├── insights.ts      # Authenticated GET /api/insights/weekly
        │   └── metrics.ts       # Screentime, steps, and weight endpoints
        ├── services/
        │   └── insights.ts      # Consistency, anomalies, correlations & risk engine
        ├── utils/
        │   └── date.ts          # UTC-safe calendar-day helpers
        ├── __tests__/           # API, CORS, ingest, date & insights unit tests
        └── app.ts
```

---

## MacroDroid Sync Architecture

Screen time and step counts sync automatically from Android to `https://blocklog-api.onrender.com/api/ingest/...` using the `x-api-key` header (raw key, no `Bearer` prefix):

- **Screen Time (3 Macros + `ScreenTimer` stopwatch + `daily_screen_mins` integer):**
  1. **`ST - Start Timer`** — Trigger: `Screen On` → Starts `ScreenTimer`.
  2. **`ST - Stop & Add`** — Trigger: `Screen Off` (5s cooldown) → Pauses stopwatch, adds elapsed minutes to `daily_screen_mins`, resets stopwatch, and chains `ST - Sync to BlockLog`.
  3. **`ST - Sync to BlockLog`** — Trigger: `23:55` daily (10s cooldown) → Sends `POST /api/ingest/screentime` with integer minutes. Uses a nested `If (http_code 200–299)` → `If (23:54–23:59)` check to reset `daily_screen_mins` to `0` once per night without triggering false failure alerts during the day.
- **Steps:** Syncs every 10 minutes via `BlockLog Step Sync`.

---

## Local Development & Verification

```bash
# 1. Server typecheck
.\server\node_modules\.bin\tsc -p server\tsconfig.json --noEmit

# 2. Client production build
npm --prefix client run build

# 3. Push updates (auto-deploys to Render & Vercel / Capacitor)
git push origin v2-fullstack
```

---

## Environment Variables

**Server (`.env` / Render):**
- `CLIENT_URL` — Comma-separated allowed origins (include your Vercel URL and Capacitor origins for CORS with credentials)
- API key and database connection variables required by `ingest.ts` and Prisma

---

## Roadmap

- Optional LLM adapter for **AI Weekly Debriefs** built on top of `GET /api/insights/weekly`
- **Natural-Language Quick Log** parser for logging habits, steps, and weight in a single sentence
