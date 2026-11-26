# English Learning App API

Express API for the English Learning App. It provides authentication, vocabulary, practice, lessons, and course management. The Next.js app lives in the sibling [`frontend/`](../frontend/) directory.

## Requirements

- Node.js 22.18.x or 24.11 or newer
- npm 10.9
- PostgreSQL 15 or newer for direct development and integration tests

## Run locally

```bash
npm ci
cp .env.example .env
```

Set `DATABASE_URL` in `.env` to a local PostgreSQL database. Generate a secret with `openssl rand -hex 32` and put it in `JWT_SECRET`. Then initialize the schema and seed the standard roles and plans:

```bash
npm run db:update
node --env-file=.env --import tsx src/prisma/run-seed.ts
npm run dev
```

The API listens on port 4000 by default. Set `PORT` to change it. Start the frontend separately; it proxies `/api/*` to `http://localhost:4000` unless `BACKEND_API_URL` is set in the frontend environment.

To run the API with Prisma Composer locally, use `npm run dev:composer`. Deployment uses `npm run deploy` and Prisma Compute; configure the Composer and database credentials in your deployment environment.

## Tests

`npm test` runs the integration and unit tests. Integration tests truncate application tables, so set `TEST_DATABASE_URL` to a dedicated PostgreSQL database whose name ends in `_test`. The test database must be different from `DATABASE_URL`. Never point it at a database with data you need.

## API and feature guides

- [API reference](API.md)
- [Course and lesson guide](LESSONS.md)
- [Vocabulary authoring guide](VOCABULARY_AUTHORING.md)

Sample content is opt-in. See the lesson guide or `package.json` for the seed commands.
