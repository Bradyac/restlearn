/**
 * password.test.ts — Unit tests for the password hashing helpers.
 *
 * Argon2 is slow by design; these tests use the minimum cost parameters
 * implicitly set by the library defaults (the values in src/lib/password.ts
 * are the ones we care about; here we just test the interface).
 */
import { describe, it, expect } from 'vitest';
import { hashPassword, verifyPassword } from '../../src/lib/password.js';

describe('hashPassword', () => {
  it('returns a string that starts with the argon2id identifier', async () => {
    const hash = await hashPassword('my-secret-password');
    // Argon2id hashes start with $argon2id$
    expect(hash).toMatch(/^\$argon2id\$/);
  });

  it('produces different hashes for the same password (random salt)', async () => {
    const a = await hashPassword('same-password');
    const b = await hashPassword('same-password');
    expect(a).not.toBe(b);
  });
});

describe('verifyPassword', () => {
  it('returns true for the correct password', async () => {
    const hash = await hashPassword('correct-horse-battery-staple');
    const result = await verifyPassword(hash, 'correct-horse-battery-staple');
    expect(result).toBe(true);
  });

  it('returns false for an incorrect password', async () => {
    const hash = await hashPassword('correct-horse-battery-staple');
    const result = await verifyPassword(hash, 'wrong-password');
    expect(result).toBe(false);
  });

  it('rejects very long passwords consistently', async () => {
    const long = 'a'.repeat(200);
    const hash = await hashPassword(long);
    expect(await verifyPassword(hash, long)).toBe(true);
    expect(await verifyPassword(hash, 'a'.repeat(199))).toBe(false);
  });
});
