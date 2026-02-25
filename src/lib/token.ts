/**
 * token.ts — JWT helpers for access and refresh tokens.
 *
 * Access token  — short-lived (default 15 min), carries userId + email.
 * Refresh token — long-lived (default 7 days), carries only userId + a unique
 *                 jti (JWT ID) so we can identify the specific token in the DB.
 *
 * We use two separate secrets so a leaked refresh secret doesn't compromise
 * access tokens and vice-versa.
 */
import { createHmac, randomBytes } from 'crypto';
import jwt from 'jsonwebtoken';
import { config } from './config.js';
import { UnauthorizedError } from './errors.js';

export interface AccessTokenPayload {
  sub: string; // userId
  email: string;
}

export interface RefreshTokenPayload {
  sub: string; // userId
  jti: string; // unique token family ID — stored hashed in DB
}

// ── Access token ──────────────────────────────────────────────────────────────

export function signAccessToken(payload: AccessTokenPayload): string {
  return jwt.sign(payload, config.JWT_ACCESS_SECRET, {
    expiresIn: config.JWT_ACCESS_EXPIRES_IN,
    issuer: 'restlearn',
  } as jwt.SignOptions);
}

export function verifyAccessToken(token: string): AccessTokenPayload {
  try {
    const decoded = jwt.verify(token, config.JWT_ACCESS_SECRET, {
      issuer: 'restlearn',
    }) as jwt.JwtPayload & AccessTokenPayload;

    return { sub: decoded.sub as string, email: decoded.email };
  } catch {
    throw new UnauthorizedError('Access token invalid or expired');
  }
}

// ── Refresh token ─────────────────────────────────────────────────────────────

/** Generates a cryptographically random raw refresh token string. */
export function generateRefreshTokenRaw(): string {
  return randomBytes(40).toString('hex');
}

/**
 * Signs the raw token as a JWT so the client receives an opaque-but-verifiable
 * string. The jti inside equals the raw token itself (we hash it before DB
 * storage, so the raw value is never persisted).
 */
export function signRefreshToken(payload: RefreshTokenPayload): string {
  return jwt.sign(payload, config.JWT_REFRESH_SECRET, {
    expiresIn: config.JWT_REFRESH_EXPIRES_IN_SECONDS,
    issuer: 'restlearn',
  } as jwt.SignOptions);
}

export function verifyRefreshToken(token: string): RefreshTokenPayload {
  try {
    const decoded = jwt.verify(token, config.JWT_REFRESH_SECRET, {
      issuer: 'restlearn',
    }) as jwt.JwtPayload & RefreshTokenPayload;

    return { sub: decoded.sub as string, jti: decoded.jti as string };
  } catch {
    throw new UnauthorizedError('Refresh token invalid or expired');
  }
}

// ── Hashing ───────────────────────────────────────────────────────────────────

/**
 * Hashes the raw refresh token with HMAC-SHA256 before storing in DB.
 * We use the refresh secret as the HMAC key — this means the hash is
 * useless to an attacker who only has the DB (they'd need the secret too).
 */
export function hashRefreshToken(rawToken: string): string {
  return createHmac('sha256', config.JWT_REFRESH_SECRET).update(rawToken).digest('hex');
}
