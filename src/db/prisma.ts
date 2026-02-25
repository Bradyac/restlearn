/**
 * prisma.ts — Singleton PrismaClient.
 *
 * A single client instance is shared across the application.
 * In tests we create a separate client pointed at TEST_DATABASE_URL.
 */
import { PrismaClient } from '@prisma/client';

declare global {
  // Prevent multiple instances during hot-reload in dev
  // eslint-disable-next-line no-var
  var __prisma: PrismaClient | undefined;
}

export const prisma: PrismaClient =
  global.__prisma ??
  new PrismaClient({
    log:
      process.env.NODE_ENV === 'development'
        ? ['query', 'warn', 'error']
        : ['warn', 'error'],
  });

if (process.env.NODE_ENV !== 'production') {
  global.__prisma = prisma;
}
