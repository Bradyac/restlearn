/**
 * token.test.ts — Unit tests for JWT helpers.
 *
 * These tests are fast and require no DB. They verify:
 *   - Access tokens can be signed and verified
 *   - Refresh tokens can be signed and verified
 *   - Invalid/tampered tokens are rejected
 *   - hashRefreshToken produces consistent output
 */
import { describe, it, expect } from 'vitest';
import {
  signAccessToken,
  verifyAccessToken,
  signRefreshToken,
  verifyRefreshToken,
  hashRefreshToken,
  generateRefreshTokenRaw,
} from '../../src/lib/token.js';
import { UnauthorizedError } from '../../src/lib/errors.js';

describe('Access tokens', () => {
  const payload = { sub: 'user-123', email: 'test@example.com' };

  it('signs and verifies a valid access token', () => {
    const token = signAccessToken(payload);
    const decoded = verifyAccessToken(token);

    expect(decoded.sub).toBe(payload.sub);
    expect(decoded.email).toBe(payload.email);
  });

  it('throws UnauthorizedError for a tampered token', () => {
    const token = signAccessToken(payload);
    const tampered = token.slice(0, -5) + 'XXXXX';

    expect(() => verifyAccessToken(tampered)).toThrow(UnauthorizedError);
  });

  it('throws UnauthorizedError for a completely invalid string', () => {
    expect(() => verifyAccessToken('not.a.jwt')).toThrow(UnauthorizedError);
  });
});

describe('Refresh tokens', () => {
  const payload = { sub: 'user-456', jti: 'random-jti-value' };

  it('signs and verifies a valid refresh token', () => {
    const token = signRefreshToken(payload);
    const decoded = verifyRefreshToken(token);

    expect(decoded.sub).toBe(payload.sub);
    expect(decoded.jti).toBe(payload.jti);
  });

  it('throws UnauthorizedError for a tampered refresh token', () => {
    const token = signRefreshToken(payload);
    const tampered = token.slice(0, -5) + 'YYYYY';

    expect(() => verifyRefreshToken(tampered)).toThrow(UnauthorizedError);
  });
});

describe('hashRefreshToken', () => {
  it('returns the same hash for the same input', () => {
    const raw = generateRefreshTokenRaw();
    expect(hashRefreshToken(raw)).toBe(hashRefreshToken(raw));
  });

  it('returns different hashes for different inputs', () => {
    const a = generateRefreshTokenRaw();
    const b = generateRefreshTokenRaw();
    expect(hashRefreshToken(a)).not.toBe(hashRefreshToken(b));
  });

  it('returns a hex string of expected length (SHA-256 = 64 hex chars)', () => {
    const hash = hashRefreshToken('any-raw-token');
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe('generateRefreshTokenRaw', () => {
  it('generates unique values', () => {
    const tokens = Array.from({ length: 10 }, generateRefreshTokenRaw);
    const unique = new Set(tokens);
    expect(unique.size).toBe(10);
  });

  it('generates hex strings of expected length (40 bytes = 80 hex chars)', () => {
    const token = generateRefreshTokenRaw();
    expect(token).toMatch(/^[0-9a-f]{80}$/);
  });
});
