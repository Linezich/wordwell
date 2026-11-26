# English Learning App

Next.js app for vocabulary practice, review, lessons, and vocabulary authoring. The Express API is in the sibling `backend/` directory.

## Run locally

Use Node.js 22.18.x or 24.11 or newer and npm:

```bash
npm ci
npm run dev
```

Start the backend separately. The frontend sends `/api/*` requests to `http://localhost:4000` by default. To use another API address, copy `.env.example` to `.env.local` and set `BACKEND_API_URL`.

Open `http://localhost:3000` after Next.js starts.

## Checks

```bash
npm run lint
npm test
```

The pronunciation asset script runs before development, build, and start commands. See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for the included eSpeak NG license.
