# WordWell

WordWell is a full-stack English-learning app for building vocabulary, practicing recall and multiple-choice questions, following lessons and courses, and reviewing words over time.

The project is split into two apps:

- [`frontend/`](frontend/README.md) — Next.js web application.
- [`backend/`](backend/README.md) — Express API, authentication, learning data, and Prisma schema.

Each app has its own setup instructions and environment-variable example. Start the backend first, then the frontend. The frontend proxies `/api/*` to `http://localhost:4000` by default.
