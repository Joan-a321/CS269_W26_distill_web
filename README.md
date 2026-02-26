# News-to-Markdown Web App

This repo now includes a web app interface that converts article URLs into cleaned Markdown (`news.md`) using authenticated API calls.

## Architecture

- Frontend: React + Vite in `client/`
- Backend: Express + Passport session auth in `server/`
- Extraction pipeline: `fetch HTML -> Readability -> Turndown -> Markdown`

## Prerequisites

- Node.js 18+
- npm 9+
- A Google OAuth client

## 1) Configure OAuth and server env

1. In Google Cloud Console, create an OAuth client with callback URL:
   - `http://localhost:3001/auth/google/callback`
2. Copy env template:
   - `cp server/.env.example server/.env`
3. Fill at least:
   - `SESSION_SECRET`
   - `GOOGLE_CLIENT_ID`
   - `GOOGLE_CLIENT_SECRET`

`OAUTH_CLIENT_ID` / `OAUTH_CLIENT_SECRET` / `OAUTH_CALLBACK_URL` are also accepted as aliases.

## 2) Install dependencies

From repo root:

```bash
npm install
```

## 3) Client env (optional)

Copy example file if you want to explicitly set API base URL:

```bash
cp client/.env.example client/.env
```

- In development, you can leave `VITE_API_BASE_URL` empty and rely on the Vite proxy.
- In production, set `VITE_API_BASE_URL` to your backend origin.

## 4) Run in development

From repo root:

```bash
npm run dev
```

Or run separately:

```bash
npm run dev:server
npm run dev:client
```

Default URLs:

- Frontend: `http://localhost:5173`
- Backend: `http://localhost:3001`

When running with Vite dev server, `/api`, `/auth`, and `/health` are proxied to the backend.

## 5) Usage flow

1. Open the frontend in browser.
2. Click **Sign in with Google**.
3. Paste a news/article URL.
4. Click **Convert to Markdown**.
5. Copy from the textarea or click **Download as news.md**.

## API summary

- `GET /auth/google`
- `GET /auth/google/callback`
- `GET /auth/me`
- `POST /auth/logout`
- `POST /api/article-to-markdown` (requires authenticated session)
