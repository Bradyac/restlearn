# restlearn — Minimal Teachable REST API

A production-shaped but deliberately minimal REST API backend that demonstrates
core HTTP/REST patterns clearly. Every decision is made to be readable and
explainable, not abstract away.

**Stack:** TypeScript · Fastify · PostgreSQL · Prisma · Zod · JWT · Argon2 · Vitest

---

## What it teaches

| Concept | Where to look |
|---|---|
| Request lifecycle (parse → validate → handle → respond) | `src/app.ts` + any route file |
| Input validation with Zod + Fastify JSON Schema | `src/modules/*/auth.schemas.ts` |
| JWT access tokens + refresh token rotation | `src/lib/token.ts` + `src/modules/auth/auth.service.ts` |
| Password hashing (Argon2id) | `src/lib/password.ts` |
| Central error handling | `src/plugins/errorHandler.ts` |
| Structured logging with pino | Built into Fastify + `src/app.ts` |
| Env config validation at startup | `src/lib/config.ts` |
| Prisma schema → migration → typed client | `prisma/schema.prisma` |
| Integration testing with `fastify.inject()` | `tests/integration/` |
| Cross-user access control (403 vs 404) | `src/modules/tasks/tasks.service.ts` |

See [`docs/learning-notes.md`](docs/learning-notes.md) for a narrative walkthrough.

---

## Prerequisites

- Node.js ≥ 20
- Docker + Docker Compose
- `npm` (or `pnpm` / `yarn` — adjust commands accordingly)

---

## Setup

### 1. Clone + install

```bash
git clone <repo-url> restlearn
cd restlearn
npm install
```

### 2. Configure environment

```bash
cp .env.example .env
```

Open `.env` and set at minimum:

```dotenv
JWT_ACCESS_SECRET="$(openssl rand -hex 32)"
JWT_REFRESH_SECRET="$(openssl rand -hex 32)"
```

The `DATABASE_URL` and `TEST_DATABASE_URL` default to the Docker Compose service below.

### 3. Start PostgreSQL

```bash
docker compose up -d
```

This starts one Postgres 16 container. The `docker/init-test-db.sql` script
creates a second database (`restlearn_test`) on first boot.

Wait for it to be healthy:

```bash
docker compose ps   # Status should be "healthy"
```

### 4. Run migrations

```bash
# Creates the tables in restlearn (dev) database
npm run migrate -- --name init

# Apply to test database as well
DATABASE_URL="postgresql://restlearn:secret@localhost:5432/restlearn_test" \
  npx prisma migrate deploy
```

### 5. (Optional) Seed demo data

```bash
npm run seed
# Creates user: demo@example.com / password123 + 2 demo tasks
```

### 6. Start the server

```bash
# Development (hot-reload)
npm run dev

# Production build + start
npm run build && npm start
```

The server listens on `http://localhost:3000` by default.

---

## Running tests

Tests require the test database to have migrations applied (step 4 above).

```bash
# Run all tests once
npm test

# Watch mode
npm run test:watch

# With coverage report
npm run test:coverage
```

Tests are split into:
- `tests/unit/` — token helpers, password helpers (no DB, very fast)
- `tests/integration/` — full HTTP flow through a real Postgres test DB

---

## API reference (quick)

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| `POST` | `/auth/register` | — | Create account |
| `POST` | `/auth/login` | — | Get token pair |
| `POST` | `/auth/refresh` | — | Rotate refresh token |
| `POST` | `/auth/logout` | — | Revoke refresh token |
| `GET` | `/me` | Bearer | Current user profile |
| `GET` | `/tasks` | Bearer | List tasks (pagination + filter) |
| `POST` | `/tasks` | Bearer | Create task |
| `GET` | `/tasks/:id` | Bearer | Get single task |
| `PATCH` | `/tasks/:id` | Bearer | Partial update |
| `DELETE` | `/tasks/:id` | Bearer | Delete task |
| `GET` | `/health` | — | Health check |

---

## Phase D — Full curl walkthrough

Set a variable for convenience:

```bash
BASE="http://localhost:3000"
```

### 1. Register

```bash
curl -s -X POST $BASE/auth/register \
  -H "Content-Type: application/json" \
  -d '{"email":"alice@example.com","password":"password123"}' | jq
```

Expected `201`:
```json
{
  "user": {
    "id": "550e8400-e29b-41d4-a716-446655440000",
    "email": "alice@example.com"
  }
}
```

### 2. Login

```bash
TOKENS=$(curl -s -X POST $BASE/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"alice@example.com","password":"password123"}')

ACCESS=$(echo $TOKENS | jq -r .accessToken)
REFRESH=$(echo $TOKENS | jq -r .refreshToken)

echo "Access:  $ACCESS"
echo "Refresh: $REFRESH"
```

### 3. Get current user

```bash
curl -s $BASE/me \
  -H "Authorization: Bearer $ACCESS" | jq
```

### 4. Create a task

```bash
TASK=$(curl -s -X POST $BASE/tasks \
  -H "Authorization: Bearer $ACCESS" \
  -H "Content-Type: application/json" \
  -d '{"title":"Write unit tests","description":"Cover token helpers","status":"todo"}')

TASK_ID=$(echo $TASK | jq -r .task.id)
echo "Created task: $TASK_ID"
```

### 5. List tasks

```bash
curl -s "$BASE/tasks?page=1&limit=10" \
  -H "Authorization: Bearer $ACCESS" | jq
```

Filter by status:

```bash
curl -s "$BASE/tasks?status=todo" \
  -H "Authorization: Bearer $ACCESS" | jq
```

### 6. Get a single task

```bash
curl -s $BASE/tasks/$TASK_ID \
  -H "Authorization: Bearer $ACCESS" | jq
```

### 7. Update a task

```bash
curl -s -X PATCH $BASE/tasks/$TASK_ID \
  -H "Authorization: Bearer $ACCESS" \
  -H "Content-Type: application/json" \
  -d '{"status":"done"}' | jq
```

### 8. Refresh the access token

```bash
NEW_TOKENS=$(curl -s -X POST $BASE/auth/refresh \
  -H "Content-Type: application/json" \
  -d "{\"refreshToken\":\"$REFRESH\"}")

NEW_ACCESS=$(echo $NEW_TOKENS | jq -r .accessToken)
NEW_REFRESH=$(echo $NEW_TOKENS | jq -r .refreshToken)
echo "New access: $NEW_ACCESS"
```

### 9. Delete the task

```bash
curl -s -X DELETE $BASE/tasks/$TASK_ID \
  -H "Authorization: Bearer $NEW_ACCESS" -w "\nHTTP %{http_code}\n"
```

Expected: `HTTP 204`

### 10. Logout

```bash
curl -s -X POST $BASE/auth/logout \
  -H "Content-Type: application/json" \
  -d "{\"refreshToken\":\"$NEW_REFRESH\"}" -w "\nHTTP %{http_code}\n"
```

Expected: `HTTP 204`

Verify the refresh token is now revoked:

```bash
curl -s -X POST $BASE/auth/refresh \
  -H "Content-Type: application/json" \
  -d "{\"refreshToken\":\"$NEW_REFRESH\"}" | jq
# Expected: 401 Unauthorized
```

---

## npm scripts

| Script | Purpose |
|--------|---------|
| `npm run dev` | Start with tsx hot-reload |
| `npm run build` | Compile TypeScript to `dist/` |
| `npm start` | Run compiled `dist/server.js` |
| `npm test` | Run all tests once |
| `npm run test:watch` | Watch mode |
| `npm run test:coverage` | Coverage report |
| `npm run migrate` | Run Prisma migrate dev |
| `npm run migrate:deploy` | Apply migrations (production) |
| `npm run seed` | Load demo data |
| `npm run lint` | ESLint |
| `npm run format` | Prettier |

---

## Project structure

```
src/
├── server.ts          Entry point — listen()
├── app.ts             Fastify factory — plugins + routes
├── db/
│   └── prisma.ts      Singleton PrismaClient
├── lib/
│   ├── config.ts      Zod-validated env config
│   ├── errors.ts      Typed AppError subclasses
│   ├── token.ts       JWT sign/verify/hash helpers
│   └── password.ts    Argon2id hash/verify
├── plugins/
│   ├── authenticate.ts  fastify.authenticate decorator
│   ├── errorHandler.ts  Central error → HTTP response
│   ├── rateLimit.ts     @fastify/rate-limit on auth routes
│   └── requestId.ts     UUID request ID + X-Request-Id header
└── modules/
    ├── auth/
    │   ├── auth.schemas.ts   Zod + JSON Schema definitions
    │   ├── auth.service.ts   Business logic (register/login/refresh/logout)
    │   └── auth.routes.ts    Thin route handlers
    └── tasks/
        ├── tasks.schemas.ts
        ├── tasks.service.ts
        └── tasks.routes.ts
```

---

## Further reading

- [`docs/learning-notes.md`](docs/learning-notes.md) — Deep dive into design decisions
- [`docs/future-upgrades.md`](docs/future-upgrades.md) — What to add for production
