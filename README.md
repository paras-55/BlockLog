# BlockLog

**BlockLog** is a full-stack Progressive Web App (PWA) for daily habit tracking, weight and step trend visualization, and gesture-driven task management. Built with React, TypeScript, Vite, Express, Prisma, and Neon PostgreSQL, it delivers instant optimistic UI updates across desktop and mobile with automated daily step syncing via MacroDroid.

**Live App:** https://blocklog-lovat.vercel.app

---

## Features

- **Month-Wise Habit Matrix:** Track habits across an entire month with pinned activity labels, daily completion blocks, double-click inline renaming, and automatic calculation of today's completion percentage, active daily streak, and monthly consistency.
- **Instant Optimistic Updates:** Habit toggles, renames, deletions, and task completions update immediately in the UI via TanStack Query cache updates while syncing silently to PostgreSQL in the background.
- **Weight & Steps Trend Graphs:** Log daily weight (`kg`) and step counts—including backdated entries—and visualize progress across `30D`, `90D`, or `ALL` views with configurable target goals.
- **Gesture-Driven Task List:** Manage daily tasks with a mechanical odometer counter, vertical drag-to-reorder, swipe right to complete, and swipe left to delete.
- **Automated Step Sync (MacroDroid):** Ingest daily step counts automatically from Android pedometer sensors via a single `POST` request authenticated with an `x-api-key` header.
- **Cross-Domain Authentication & Demo Mode:** Secure email/password authentication using JWTs stored in `httpOnly`, `SameSite=None`, `Secure`, `Partitioned` cookies—plus a local Demo Mode to explore the app without signing in.
- **Light / Dark Theme & PWA Support:** Installable on Android, iOS, and desktop with a smooth circular-wipe theme toggle.

---

## Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React, TypeScript, Vite, TanStack Query, Custom CSS |
| **Backend** | Node.js, Express 5, TypeScript, JWT, bcrypt |
| **Database** | Neon PostgreSQL, Prisma ORM |
| **Hosting** | Vercel (Client), Render (API) |
| **Automation** | MacroDroid (`POST /api/ingest/steps`) |

---

## Project Structure

```text
├── client/                 # Vite + React + TypeScript frontend
│   └── src/
│       ├── api/            # API fetch wrapper
│       ├── components/     # HabitMatrix, TaskList, TrendChart, SettingsModal
│       └── App.tsx         # Auth shell, layout, theme toggle, stats header
├── server/                 # Express 5 + Prisma + TypeScript backend
│   └── src/
│       ├── middleware/     # JWT auth & error handling
│       ├── routes/         # Auth, habits, tasks, metrics & step ingestion
│       └── utils/          # JWT cookie helpers & API key generation
├── icon.png                # App icon
└── README.md
```

---

## Local Development

### 1. Clone the Repository
```bash
git clone [https://github.com/paras-55/BlockLog.git](https://github.com/paras-55/BlockLog.git)
cd BlockLog
```

### 2. Backend Setup (`server/`)
```bash
cd server
npm install
npx prisma generate
npx prisma db push
npm run dev
```
Configure the required environment variables in `server/.env` (such as `DATABASE_URL`, `JWT_SECRET`, and allowed CORS origins).

### 3. Frontend Setup (`client/`)
```bash
cd client
npm install
npm run dev
```
Set your API base URL in `client/.env` if pointing to a local or custom backend server.

---

## Automated Step Sync Setup (MacroDroid)

1. Sign in to **BlockLog** and open **Sync Setup** in the bottom-right corner.
2. Click **Rotate API Key** and copy the generated raw key (shown once).
3. In MacroDroid, configure an **HTTP Request** action with:
   - **Method:** `POST`
   - **URL:** `https://blocklog-api.onrender.com/api/ingest/steps`
   - **Content-Type:** `application/json`
   - **Header:** `x-api-key: <your-raw-api-key>`
   - **Body:** `{"steps": {lv=today_steps}}`
   - **Settings:** Enable **Block next actions until complete** and set timeout to `60s`.

---

## Keyboard Shortcuts

- `←` / `→` — Switch to previous / next month
- `T` — Jump to today
- `/` — Focus the new habit input

---

## License

MIT
