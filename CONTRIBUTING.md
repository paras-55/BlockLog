# Contributing to BlockLog

## Local setup

Use Node.js 20.19+ or 22.12+. Copy `server/.env.example` to `server/.env` and `client/.env.example` to `client/.env.local`, then replace the database placeholders with your own PostgreSQL connection strings. The server needs `DATABASE_URL`, `DIRECT_URL`, and `JWT_SECRET`; `NODE_ENV`, `PORT`, `CLIENT_URL`, and `COOKIE_SECURE` have development defaults. The client uses `VITE_API_URL` to select the API (it defaults to `http://localhost:3001`).

```powershell
npm --prefix server ci
npm --prefix client ci
npm --prefix server run prisma:generate
npm --prefix server run dev
npm --prefix client run dev
```

Run the server and client commands in separate terminals. Never commit `.env` or real credentials.

## Changes and pull requests

Create a focused topic branch from the repository's default branch. Keep pull requests small, describe user-visible changes and any data/API impact, and include screenshots for UI changes where useful. Do not include secrets, generated output, or unrelated files.

## Checks

Run the relevant checks before opening a pull request:

```powershell
.\server\node_modules\.bin\tsc -p server\tsconfig.json --noEmit
npm --prefix client run build
npm --prefix server test
git diff --check
```
