# Future Upgrades

This document catalogs concrete improvements to make `restlearn` production-
grade and enterprise-ready. Each item includes: what it is, why you'd add it,
and what changes in this repo.

Items are grouped by category and roughly ordered from most-impactful to
nice-to-have.

---

## Security

### Refresh Token Family Invalidation
**What:** When a revoked refresh token is reused (reuse attack), revoke *all*
tokens in the same rotation chain (the "family"), not just the presented one.

**Why:** Prevents an attacker who stole a refresh token and already rotated it
from continuing to impersonate the user.

**Changes:** Walk the `replacedByTokenId` chain from the root to mark every
descendant `revokedAt`. Add a `familyId` column (set at login, inherited on
rotation) for efficient bulk revocation: `UPDATE refresh_tokens WHERE familyId = ?`.

---

### HTTPS / TLS Termination
**What:** Serve over HTTPS. In production, terminate TLS at a load balancer
(nginx, AWS ALB) or use a Fastify TLS plugin with Let's Encrypt.

**Why:** JWTs and passwords in transit must be encrypted.

**Changes:** Add a `@fastify/helmet` plugin for security headers. Document
reverse-proxy setup (nginx `proxy_pass`) in a `docs/deployment.md`.

---

### HttpOnly Cookie for Refresh Token
**What:** Store the refresh token in a `Set-Cookie: refreshToken=...; HttpOnly;
Secure; SameSite=Strict` header instead of the response body.

**Why:** JavaScript cannot read HttpOnly cookies → protects against XSS.

**Changes:** `POST /auth/login` sets the cookie; `POST /auth/refresh` reads it
from `req.cookies`; `POST /auth/logout` clears it. Add `@fastify/cookie`.
The access token can stay in the response body (held in memory by the client).

---

### Argon2 Parameter Tuning
**What:** Benchmark Argon2 parameters on production hardware and tune
`memoryCost`, `timeCost`, and `parallelism` to target ~250–500 ms per hash.

**Why:** Too fast = vulnerable to brute force; too slow = DoS vector.

**Changes:** Move the Argon2 options to `config.ts` (environment-configurable).
Add a `scripts/benchmark-argon2.ts` script.

---

### Request Signing / HMAC for Webhooks
**What:** If you add webhooks (events pushed to subscribers), sign the payload
with HMAC-SHA256 so receivers can verify authenticity.

**Why:** Without signing, anyone who knows your endpoint can send fake events.

**Changes:** Add a `webhooks` module with a `sign()` helper and verification
middleware for incoming webhook acknowledgements.

---

### Input Sanitisation
**What:** Strip HTML / SQL injection attempts from string fields beyond Zod's
type checks.

**Why:** Defence in depth — even with parameterised queries (Prisma handles
this), extra sanitisation is prudent for fields that end up in emails or logs.

**Changes:** Add a sanitiser utility (e.g. `DOMPurify` server-side or a simple
strip-tags pass) called before storing `description` fields.

---

### Secrets Management
**What:** Load JWT secrets and DB credentials from a secrets manager (HashiCorp
Vault, AWS Secrets Manager, Doppler) instead of environment variables.

**Why:** Env vars can leak in crash dumps, `ps` output, and CI logs.

**Changes:** Add an `src/lib/secrets.ts` bootstrap step that fetches secrets
at startup (before `config.ts` parses them). Requires an SDK for your chosen
provider.

---

## Architecture

### Repository Layer
**What:** Add a `src/repositories/` layer between services and Prisma.

**Why:** Makes it easier to swap the database, mock data access in unit tests
without spinning up Postgres, and test services independently of DB queries.

**Changes:** Create `UserRepository`, `TaskRepository`, `RefreshTokenRepository`
with typed methods (`findById`, `create`, etc.). Services receive repository
instances via constructor injection.

**Trade-off:** Adds a layer of indirection. Only worth it if you're running
dozens of microservices or need pluggable storage.

---

### Dependency Injection Container
**What:** Use a DI container (e.g. `tsyringe`, `awilix`) to wire up
repositories, services, and plugins.

**Why:** Avoids singleton globals; makes unit testing much easier (inject mocks).

**Changes:** Register all classes in a container in `src/app.ts`; route handlers
receive services via container resolution rather than direct imports.

---

### Event-Driven Side Effects
**What:** Emit internal events for domain actions (UserRegistered, TaskCompleted)
and handle side effects (send welcome email, update analytics) in separate listeners.

**Why:** Keeps the service layer focused on one thing; side effects don't block
the HTTP response.

**Changes:** Add a lightweight in-process event bus (`EventEmitter` or `eventemitter2`).
For durability, use a message queue (BullMQ + Redis, or SQS).

---

### CQRS (Command Query Responsibility Segregation)
**What:** Separate read models (optimised for queries) from write models
(enforcing invariants).

**Why:** Lets you scale reads independently, add denormalised read tables, and
keep write logic clean.

**Changes:** Significant refactor. Create `commands/` (create, update, delete)
and `queries/` (list, get) directories with separate handlers.

---

## Observability

### OpenAPI / Swagger UI
**What:** Generate an OpenAPI 3.0 spec from route schemas and serve a Swagger
UI at `/docs`.

**Why:** Interactive documentation that's always in sync with the code.

**Changes:** Install `@fastify/swagger` and `@fastify/swagger-ui`. Convert all
Fastify JSON schemas to include `description` and `example` fields. Register
the plugins in `src/app.ts`.

---

### Distributed Tracing (OpenTelemetry)
**What:** Instrument the app with OpenTelemetry to emit traces to Jaeger,
Zipkin, or Honeycomb.

**Why:** Understand latency breakdowns across DB queries, token verification,
and external calls.

**Changes:** Add `@opentelemetry/sdk-node` and auto-instrument Fastify + Prisma.
Configure an exporter (OTLP, Jaeger). Add trace context propagation headers.

---

### Metrics (Prometheus)
**What:** Expose a `/metrics` endpoint in Prometheus format.

**Why:** Real-time visibility into request rates, error rates, and latencies.
Dashboards in Grafana.

**Changes:** Install `@fastify/metrics` (wraps `prom-client`). Add custom
counters for business events (registrations, task completions).

---

### Centralised Log Aggregation
**What:** Ship pino JSON logs to a central store (Grafana Loki, Datadog, ELK).

**Why:** Query logs across multiple instances; set alerts on error patterns.

**Changes:** In production, pipe stdout to a log shipper (Fluentd, Vector).
Ensure logs include `requestId`, `userId`, and `traceId` for correlation.

---

### Health + Readiness Probes
**What:** Separate `/health/live` (process is up) and `/health/ready` (DB
connection OK, ready to serve traffic) endpoints.

**Why:** Kubernetes uses liveness probes to restart dead pods and readiness
probes to remove pods from load balancer rotation.

**Changes:** The current `/health` endpoint becomes `/health/live`. Add
`/health/ready` that runs `prisma.$queryRaw\`SELECT 1\`` and returns 503 if
the DB is unreachable.

---

## Scaling

### Redis-backed Rate Limiter
**What:** Replace the in-memory rate limit store with a Redis store.

**Why:** In-memory limits are per-instance — with multiple servers they're
ineffective. Redis shares state across all instances.

**Changes:** Add `ioredis`; configure `@fastify/rate-limit`'s `store` option
with a Redis client. Add a `redis` service to `docker-compose.yml`.

---

### Database Connection Pooling (PgBouncer)
**What:** Add PgBouncer in transaction-pooling mode between the app and
Postgres.

**Why:** Prisma opens one connection per query. Under high load, Postgres runs
out of connections. PgBouncer multiplexes thousands of app connections to a
small pool.

**Changes:** Update `DATABASE_URL` to point to PgBouncer. Add a PgBouncer
service to `docker-compose.yml`. Set `connection_limit = 1` in the Prisma
datasource to avoid double-pooling.

---

### Caching Layer (Redis)
**What:** Cache the result of expensive queries (e.g. `GET /tasks` with many
filters) in Redis with a short TTL.

**Why:** Reduces DB load for read-heavy endpoints.

**Changes:** Add a `src/lib/cache.ts` wrapper. Invalidate cache on write
operations (`createTask`, `updateTask`, `deleteTask`). Consider `stale-while-
revalidate` for public endpoints.

---

### Horizontal Scaling + Session Stickiness
**What:** Run multiple instances behind a load balancer (nginx, HAProxy, AWS
ALB).

**Why:** Redundancy and throughput.

**Changes:** The current stateless architecture already supports this! JWT
access tokens are self-contained; refresh tokens are in the DB (not in-memory).
Ensure the Redis rate limiter is in place so limits work across instances.

---

## Developer Experience (DX)

### Database Seeding for Different Environments
**What:** Separate seed scripts for `development`, `test`, and `demo`
environments with realistic fixture data.

**Why:** Speeds up local development; tests start with predictable state.

**Changes:** Add `prisma/seeds/development.ts`, `prisma/seeds/test.ts`. Use
`prisma db seed` with env-based branching.

---

### API Versioning
**What:** Prefix all routes with `/v1/` (URI versioning) or use `Accept:
application/vnd.restlearn.v1+json` (content negotiation).

**Why:** Allows breaking changes without breaking existing clients.

**Changes:** Register all current routes under an `/v1` prefix in `src/app.ts`.
Document the versioning strategy. When breaking changes are needed, add a `/v2`
prefix alongside (don't remove v1 immediately).

---

### OpenAPI Code Generation
**What:** Generate TypeScript SDK types and client code from the OpenAPI spec.

**Why:** Frontend teams get type-safe API clients without manual typing.

**Changes:** After adding Swagger (see above), run `openapi-typescript` to
generate `src/api-types.ts`. Publish as an npm package or monorepo package.

---

### CI/CD Pipeline
**What:** GitHub Actions (or GitLab CI) workflow that runs lint, type-check,
tests, and build on every PR.

**Why:** Catch regressions before merge. Required for safe team collaboration.

**Changes:** Add `.github/workflows/ci.yml`:
```yaml
- npm ci
- npm run lint
- npx tsc --noEmit
- docker compose up -d && sleep 5
- npx prisma migrate deploy
- npm test
```

---

## Reliability

### Database Migrations in Production
**What:** Run `prisma migrate deploy` in a pre-deployment step (not at app
startup).

**Why:** Running migrations at startup is dangerous with multiple instances
(race conditions). A dedicated migration step with deployment locks is safer.

**Changes:** Add a `migrate.ts` script that runs `prisma.$executeRaw` for the
advisory lock pattern, or use a deployment tool (Flyway, Atlas) for
production-safe migrations.

---

### Graceful Shutdown Improvements
**What:** Drain in-flight requests before shutting down, with a configurable
timeout.

**Why:** A hard `SIGTERM` response that closes the socket immediately can
corrupt in-flight transactions.

**Changes:** Use `fastify.close()` with a timeout; let active connections
complete up to N seconds. Fastify 5 has improved lifecycle hooks for this.

---

### Automated Backup + Point-in-Time Recovery
**What:** Configure Postgres WAL archiving + a backup schedule (pg_dump,
Barman, or a managed DB like AWS RDS with automated backups).

**Why:** Data loss protection.

**Changes:** Infrastructure/ops concern; document in `docs/deployment.md`.

---

### Circuit Breaker for External Services
**What:** If the app calls external APIs (email, payments), wrap calls in a
circuit breaker that opens after N failures and fails fast instead of timing out.

**Why:** Prevents a failing external dependency from backing up your request
queue.

**Changes:** Add `opossum` or a similar library. Currently not applicable since
this API has no external calls — relevant when you add email (e.g. Resend) or
payment processing.
