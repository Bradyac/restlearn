/**
 * auth.test.ts — Integration tests for authentication flows.
 *
 * Uses Fastify's inject() to send HTTP requests without a real socket,
 * and a real Postgres test database for full round-trip validation.
 *
 * Covered flows:
 *   - register → login → refresh → logout
 *   - GET /me with valid and invalid tokens
 *   - Duplicate email → 409
 *   - Wrong password → 401
 *   - Refresh with revoked token → 401
 *   - Refresh after logout → 401
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { createTestApp, cleanDatabase } from '../helpers/app.js';

let app: FastifyInstance;

beforeAll(async () => {
  app = await createTestApp();
});

afterAll(async () => {
  await app.close();
});

beforeEach(async () => {
  await cleanDatabase();
});

// ── Register ──────────────────────────────────────────────────────────────────

describe('POST /auth/register', () => {
  it('registers a new user and returns 201 with user id + email', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/auth/register',
      payload: { email: 'alice@example.com', password: 'password123' },
    });

    expect(res.statusCode).toBe(201);
    const body = res.json<{ user: { id: string; email: string } }>();
    expect(body.user.email).toBe('alice@example.com');
    expect(body.user.id).toBeDefined();
    // Password hash must NOT be in the response
    expect(body.user).not.toHaveProperty('passwordHash');
  });

  it('returns 409 when email is already registered', async () => {
    await app.inject({
      method: 'POST',
      url: '/auth/register',
      payload: { email: 'alice@example.com', password: 'password123' },
    });

    const res = await app.inject({
      method: 'POST',
      url: '/auth/register',
      payload: { email: 'alice@example.com', password: 'differentpassword' },
    });

    expect(res.statusCode).toBe(409);
    expect(res.json().code).toBe('CONFLICT');
  });

  it('returns 400 for an invalid email', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/auth/register',
      payload: { email: 'not-an-email', password: 'password123' },
    });
    expect(res.statusCode).toBe(400);
  });

  it('returns 400 for a short password', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/auth/register',
      payload: { email: 'bob@example.com', password: 'short' },
    });
    expect(res.statusCode).toBe(400);
  });
});

// ── Login ─────────────────────────────────────────────────────────────────────

describe('POST /auth/login', () => {
  beforeEach(async () => {
    await app.inject({
      method: 'POST',
      url: '/auth/register',
      payload: { email: 'alice@example.com', password: 'password123' },
    });
  });

  it('returns accessToken and refreshToken on valid credentials', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/auth/login',
      payload: { email: 'alice@example.com', password: 'password123' },
    });

    expect(res.statusCode).toBe(200);
    const body = res.json<{ accessToken: string; refreshToken: string }>();
    expect(body.accessToken).toBeTruthy();
    expect(body.refreshToken).toBeTruthy();
  });

  it('returns 401 for wrong password', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/auth/login',
      payload: { email: 'alice@example.com', password: 'wrong-password' },
    });
    expect(res.statusCode).toBe(401);
  });

  it('returns 401 for unregistered email', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/auth/login',
      payload: { email: 'nobody@example.com', password: 'password123' },
    });
    expect(res.statusCode).toBe(401);
  });
});

// ── GET /me ───────────────────────────────────────────────────────────────────

describe('GET /me', () => {
  it('returns user info with a valid access token', async () => {
    await app.inject({
      method: 'POST',
      url: '/auth/register',
      payload: { email: 'alice@example.com', password: 'password123' },
    });
    const loginRes = await app.inject({
      method: 'POST',
      url: '/auth/login',
      payload: { email: 'alice@example.com', password: 'password123' },
    });
    const { accessToken } = loginRes.json<{ accessToken: string }>();

    const res = await app.inject({
      method: 'GET',
      url: '/me',
      headers: { authorization: `Bearer ${accessToken}` },
    });

    expect(res.statusCode).toBe(200);
    const body = res.json<{ user: { email: string } }>();
    expect(body.user.email).toBe('alice@example.com');
  });

  it('returns 401 without a token', async () => {
    const res = await app.inject({ method: 'GET', url: '/me' });
    expect(res.statusCode).toBe(401);
  });

  it('returns 401 with a malformed token', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/me',
      headers: { authorization: 'Bearer not.a.real.token' },
    });
    expect(res.statusCode).toBe(401);
  });
});

// ── Refresh ───────────────────────────────────────────────────────────────────

describe('POST /auth/refresh', () => {
  let refreshToken: string;
  let accessToken: string;

  beforeEach(async () => {
    await app.inject({
      method: 'POST',
      url: '/auth/register',
      payload: { email: 'alice@example.com', password: 'password123' },
    });
    const loginRes = await app.inject({
      method: 'POST',
      url: '/auth/login',
      payload: { email: 'alice@example.com', password: 'password123' },
    });
    ({ accessToken, refreshToken } = loginRes.json());
  });

  it('rotates the refresh token and returns a new token pair', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/auth/refresh',
      payload: { refreshToken },
    });

    expect(res.statusCode).toBe(200);
    const body = res.json<{ accessToken: string; refreshToken: string }>();
    expect(body.accessToken).toBeTruthy();
    expect(body.refreshToken).toBeTruthy();
    // New tokens should be different from the originals
    expect(body.refreshToken).not.toBe(refreshToken);
    expect(body.accessToken).not.toBe(accessToken);
  });

  it('rejects a used (revoked) refresh token on the second use', async () => {
    // First refresh — succeeds
    await app.inject({
      method: 'POST',
      url: '/auth/refresh',
      payload: { refreshToken },
    });

    // Second use of the same token — should fail
    const res2 = await app.inject({
      method: 'POST',
      url: '/auth/refresh',
      payload: { refreshToken },
    });

    expect(res2.statusCode).toBe(401);
  });

  it('rejects an invalid/garbage refresh token', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/auth/refresh',
      payload: { refreshToken: 'garbage.token.here' },
    });
    expect(res.statusCode).toBe(401);
  });
});

// ── Logout ────────────────────────────────────────────────────────────────────

describe('POST /auth/logout', () => {
  it('revokes the refresh token and returns 204', async () => {
    await app.inject({
      method: 'POST',
      url: '/auth/register',
      payload: { email: 'alice@example.com', password: 'password123' },
    });
    const loginRes = await app.inject({
      method: 'POST',
      url: '/auth/login',
      payload: { email: 'alice@example.com', password: 'password123' },
    });
    const { refreshToken } = loginRes.json<{ refreshToken: string }>();

    const logoutRes = await app.inject({
      method: 'POST',
      url: '/auth/logout',
      payload: { refreshToken },
    });
    expect(logoutRes.statusCode).toBe(204);

    // Attempting to refresh with the revoked token should fail
    const refreshRes = await app.inject({
      method: 'POST',
      url: '/auth/refresh',
      payload: { refreshToken },
    });
    expect(refreshRes.statusCode).toBe(401);
  });

  it('returns 204 even for an already-expired/invalid token (idempotent)', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/auth/logout',
      payload: { refreshToken: 'invalid.token.here' },
    });
    // Logout is idempotent — invalid tokens are silently ignored
    expect(res.statusCode).toBe(204);
  });
});
