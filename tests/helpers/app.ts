/**
 * tests/helpers/app.ts — Test app factory and DB helpers.
 *
 * Creates a fresh Fastify instance for each test suite and wipes the test DB
 * tables between runs so tests are isolated and order-independent.
 */
import { PrismaClient } from '@prisma/client';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../../src/app.js';

// Use a dedicated Prisma client pointed at the test DB
export const testPrisma = new PrismaClient({
  datasources: { db: { url: process.env.DATABASE_URL } },
  log: [], // silent in tests
});

/**
 * Creates and returns a ready Fastify instance.
 * Call this in beforeAll(); close it in afterAll().
 */
export async function createTestApp(): Promise<FastifyInstance> {
  const app = await buildApp();
  await app.ready();
  return app;
}

/**
 * Wipes all rows from tables in dependency order.
 * Safe to call in beforeEach() — fast because test data is small.
 */
export async function cleanDatabase(): Promise<void> {
  // Delete in reverse dependency order (children before parents)
  await testPrisma.refreshToken.deleteMany();
  await testPrisma.task.deleteMany();
  await testPrisma.user.deleteMany();
}

/**
 * Convenience: register a user and return their access token.
 * Useful in task tests that need an authenticated context.
 */
export async function registerAndLogin(
  app: FastifyInstance,
  email = 'test@example.com',
  password = 'password123',
): Promise<{ accessToken: string; refreshToken: string; userId: string }> {
  // Register
  await app.inject({
    method: 'POST',
    url: '/auth/register',
    payload: { email, password },
  });

  // Login
  const loginRes = await app.inject({
    method: 'POST',
    url: '/auth/login',
    payload: { email, password },
  });

  const body = loginRes.json<{ accessToken: string; refreshToken: string }>();

  // Get userId from /me
  const meRes = await app.inject({
    method: 'GET',
    url: '/me',
    headers: { authorization: `Bearer ${body.accessToken}` },
  });
  const { user } = meRes.json<{ user: { id: string } }>();

  return { ...body, userId: user.id };
}
