# Learning Notes — How This Codebase Works

This document is a narrative walkthrough of the design decisions and patterns
in `restlearn`. Read this alongside the source code.

---

## 1. Request Lifecycle

Every HTTP request follows the same path through the stack:

```
Client
  │
  ▼
Fastify core (parse HTTP, match route)
  │
  ├─ onRequest hook: assign Request ID (src/plugins/requestId.ts)
  │
  ├─ preHandler hook (routes that need auth):
  │    fastify.authenticate → verifyAccessToken → req.user = payload
  │
  ├─ JSON Schema validation (Fastify built-in, fast):
  │    if invalid → FST_ERR_VALIDATION → errorHandler → 400
  │
  ├─ Route handler:
  │    1. Zod.safeParse(req.body)  ← refined business validation
  │    2. service function(...)    ← all business logic lives here
  │    3. reply.send(result)       ← Fastify serialises to JSON
  │
  └─ setErrorHandler (src/plugins/errorHandler.ts):
       AppError subclasses → correct status + code
       Prisma P2002 (unique violation) → 409
       Everything else → 500 (no stack trace to client)
```

**Key insight:** route handlers are intentionally thin. They do three things
only: validate → call service → return. This makes routes easy to read and
keeps testable business logic in services.

---

## 2. Validation Strategy (Two Layers)

We use two validation layers that complement each other:

### Layer 1 — Fastify JSON Schema (structural, fast)

```typescript
// tasks.schemas.ts
export const createTaskJsonSchema = {
  body: {
    type: 'object',
    required: ['title'],
    properties: {
      title: { type: 'string', minLength: 1, maxLength: 200 },
      status: { type: 'string', enum: ['todo', 'doing', 'done'] },
    },
    additionalProperties: false,  // ← rejects unknown fields
  },
};

// tasks.routes.ts
app.post('/', { schema: createTaskJsonSchema, preHandler }, async (req, reply) => {
```

Fastify compiles the JSON Schema to an AJV validator ahead of time.
This runs before the handler and is very fast (microseconds).
`additionalProperties: false` means unknown fields are rejected — important
for security (prevents mass-assignment attacks).

### Layer 2 — Zod (business rules, rich errors)

```typescript
// Inside the handler:
const body = CreateTaskBodySchema.safeParse(req.body);
if (!body.success) throw new ValidationError(body.error.issues[0]?.message);
```

Zod handles rules that JSON Schema can't express cleanly, like "at least one
field must be present" (the PATCH body check) or cross-field dependencies.
It also produces human-readable error messages.

**Why both?** JSON Schema is faster and runs before your code. Zod has better
TypeScript integration and is more expressive. In a real app you'd pick one;
here we show both so you understand the trade-off.

---

## 3. Access Tokens vs Refresh Tokens

### Access Token

- **Lifetime:** 15 minutes (configurable via `JWT_ACCESS_EXPIRES_IN`)
- **Payload:** `{ sub: userId, email, iat, exp, iss }`
- **Storage:** Client memory (never localStorage — XSS risk)
- **Signed with:** `JWT_ACCESS_SECRET`
- **Verified by:** `fastify.authenticate` preHandler on every protected request

Because access tokens are short-lived, a leaked token has limited blast radius.
Revoking them individually is impractical (you'd need a deny-list); instead,
we rely on their short expiry.

### Refresh Token

- **Lifetime:** 7 days (configurable via `JWT_REFRESH_EXPIRES_IN_SECONDS`)
- **Stored in DB:** Yes — as an HMAC-SHA256 hash (never the raw value)
- **Signed with:** `JWT_REFRESH_SECRET` (different secret from access!)
- **Used for:** Issuing new access tokens without re-entering credentials

### Rotation

On `POST /auth/refresh`:

```
Client sends: refreshToken (JWT)
   │
   ├─ verifyRefreshToken() → extracts jti (the raw token string inside JWT)
   ├─ hashRefreshToken(jti) → compute the stored hash
   ├─ DB lookup by tokenHash
   │    ├─ Not found → 401
   │    ├─ revokedAt != null → 401 (reuse detected!)
   │    └─ expiresAt < now → 401 (expired)
   │
   ├─ Generate new raw token + sign new refresh JWT
   ├─ DB transaction:
   │    CREATE new RefreshToken record
   │    UPDATE old record: revokedAt = now, replacedByTokenId = new.id
   │
   └─ Return { accessToken, refreshToken }
```

The `replacedByTokenId` field creates a rotation chain. If you wanted full
token family invalidation (detecting reuse and revoking all descendants),
you'd walk this chain. See `docs/future-upgrades.md`.

### Why hash the refresh token?

If an attacker gets a copy of your database, they should not be able to
impersonate users. Raw tokens in the DB would let them do exactly that.

We use HMAC-SHA256 with the refresh secret as the key — the hash is useless
without the secret, which is not in the DB.

---

## 4. Error Handling Design

All errors are routed through `src/plugins/errorHandler.ts`.

### Error classes (`src/lib/errors.ts`)

```typescript
export class AppError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
    message: string,
  ) { ... }
}

export class NotFoundError extends AppError {
  constructor(msg = 'Not found') { super(404, 'NOT_FOUND', msg); }
}
```

Throwing a typed error anywhere in a service automatically produces the right
HTTP response:

```typescript
// tasks.service.ts
if (!task) throw new NotFoundError('Task not found');
// → 404 { statusCode: 404, code: "NOT_FOUND", message: "Task not found", requestId: "..." }
```

### Why 404 instead of 403 for cross-user read access?

In `getTask()`, when a task exists but belongs to another user, we return 404
rather than 403. This prevents **ID enumeration** — an attacker cannot tell
whether task ID `abc123` exists; they just get "not found" either way.

For write operations (PATCH, DELETE) we return 403 because: (a) the method
itself signals write intent, so confirming "this task exists, you just can't
touch it" is less sensitive, and (b) it's useful for debugging and audit logs.

### 500 responses

Unknown errors get logged server-side (full stack trace in pino) but the
client only sees:

```json
{ "statusCode": 500, "code": "INTERNAL_SERVER_ERROR",
  "message": "An unexpected error occurred", "requestId": "..." }
```

No stack traces, no internal paths, no DB details.

---

## 5. How to Add a New Resource

Let's say you want to add a `Comment` resource (comments belong to tasks).

### Step 1 — Update Prisma schema

```prisma
// prisma/schema.prisma
model Comment {
  id        String   @id @default(uuid())
  taskId    String   @map("task_id")
  userId    String   @map("user_id")
  body      String
  createdAt DateTime @default(now()) @map("created_at")

  task Task @relation(fields: [taskId], references: [id], onDelete: Cascade)
  user User @relation(fields: [userId], references: [id])

  @@index([taskId])
  @@map("comments")
}
```

Add the back-relations to `Task` and `User` as well.

### Step 2 — Generate migration

```bash
npm run migrate -- --name add-comments
```

Prisma generates a SQL migration file and updates the TypeScript client.

### Step 3 — Create the module

```
src/modules/comments/
├── comments.schemas.ts   (CreateCommentBodySchema, etc.)
├── comments.service.ts   (listComments, createComment, deleteComment)
└── comments.routes.ts    (thin handlers)
```

### Step 4 — Register the routes

```typescript
// src/app.ts
import { commentsRoutes } from './modules/comments/comments.routes.js';

// Nest under tasks — comments are a sub-resource
app.register(fp(async (instance) => {
  instance.register(commentsRoutes, { prefix: '/tasks/:taskId/comments' });
}));
```

### Step 5 — Write tests

Add `tests/integration/comments.test.ts` following the same pattern as
`tasks.test.ts`: beforeAll creates app, beforeEach cleans DB, tests inject
requests.

---

## 6. Structured Logging

Fastify uses `pino` internally. Every request automatically logs:

```json
{"level":30,"time":1700000000000,"reqId":"550e8400-...","req":{"method":"POST","url":"/tasks"},"msg":"incoming request"}
{"level":30,"time":1700000000050,"reqId":"550e8400-...","res":{"statusCode":201},"responseTime":47,"msg":"request completed"}
```

In development, `pino-pretty` formats these as coloured human-readable output.

To add a log line inside a handler or service:

```typescript
// Inside a route handler — request logger (includes reqId automatically)
request.log.info({ taskId }, 'Task created');

// Inside app.ts / server.ts — top-level logger
app.log.warn('Something unusual happened');
```

Use structured fields (objects) rather than string interpolation — log
aggregators (Datadog, Grafana Loki) can query on fields.

---

## 7. Authentication Flow Summary

```
Register:  POST /auth/register  →  hash password → store user
Login:     POST /auth/login     →  verify password → issue token pair
                                    store refresh token hash in DB
Access:    Any protected route  →  Bearer header → verifyAccessToken
Refresh:   POST /auth/refresh   →  verify refresh JWT
                                    lookup hash in DB
                                    revoke old → issue new pair
Logout:    POST /auth/logout    →  verify JWT (leniently) → mark hash revoked
Profile:   GET /me              →  access token → return user row
```
