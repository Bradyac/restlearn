/**
 * setup.ts — Vitest global setup file.
 *
 * Runs before every test file. Sets the TEST_DATABASE_URL as DATABASE_URL
 * so all Prisma calls in tests hit the test DB, not the dev DB.
 */

// Override DATABASE_URL with the test database for all tests
if (process.env.TEST_DATABASE_URL) {
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
}

// Ensure we're in test mode
process.env.NODE_ENV = 'test';

// Provide defaults for all required env vars if not set
// (allows running tests without a full .env file in CI)
process.env.JWT_ACCESS_SECRET ??= 'test-access-secret-at-least-32-characters-long';
process.env.JWT_REFRESH_SECRET ??= 'test-refresh-secret-at-least-32-characters-long';
process.env.JWT_ACCESS_EXPIRES_IN ??= '15m';
process.env.JWT_REFRESH_EXPIRES_IN_SECONDS ??= '604800';
process.env.PORT ??= '3001';
process.env.HOST ??= '0.0.0.0';
process.env.RATE_LIMIT_MAX ??= '1000'; // high limit to avoid flakiness in tests
process.env.RATE_LIMIT_WINDOW_MS ??= '60000';
process.env.DATABASE_URL ??= 'postgresql://restlearn:secret@localhost:5432/restlearn_test';
