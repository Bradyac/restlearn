/**
 * auth.service.ts — Business logic for authentication.
 *
 * Route handlers call these functions and just return their results.
 * All DB access happens here via Prisma; no raw SQL.
 *
 * Refresh token rotation design:
 *   On POST /auth/refresh:
 *     1. Verify the JWT signature + expiry.
 *     2. Look up the stored hash in DB; reject if not found, revoked, or expired.
 *     3. Revoke the old token (set revokedAt).
 *     4. Issue new access + refresh tokens.
 *     5. Store new refresh token hash, linking replacedByTokenId → new record.
 *
 *   If a token that was already revoked is presented again (reuse attack),
 *   the DB lookup returns a revoked record → we reject immediately.
 *   A more aggressive strategy would invalidate the entire token family
 *   (all tokens with the same root ancestor) — see docs/future-upgrades.md.
 */
import { prisma } from '../../db/prisma.js';
import { hashPassword, verifyPassword } from '../../lib/password.js';
import {
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
  hashRefreshToken,
  generateRefreshTokenRaw,
} from '../../lib/token.js';
import { config } from '../../lib/config.js';
import { ConflictError, UnauthorizedError } from '../../lib/errors.js';
import type { RegisterBody, LoginBody } from './auth.schemas.js';

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function makeRefreshTokenPair(userId: string): {
  raw: string;
  jwt: string;
  hash: string;
  expiresAt: Date;
} {
  const raw = generateRefreshTokenRaw();
  const expiresAt = new Date(Date.now() + config.JWT_REFRESH_EXPIRES_IN_SECONDS * 1000);
  const signed = signRefreshToken({ sub: userId, jti: raw });
  const hash = hashRefreshToken(raw);
  return { raw: signed, jwt: signed, hash, expiresAt };
}

// ── Service functions ─────────────────────────────────────────────────────────

export async function register(body: RegisterBody): Promise<{ id: string; email: string }> {
  // Check uniqueness before hashing (cheaper); the DB unique index is the
  // final guard in case of a race condition.
  const existing = await prisma.user.findUnique({ where: { email: body.email } });
  if (existing) {
    throw new ConflictError('Email is already registered');
  }

  const passwordHash = await hashPassword(body.password);

  const user = await prisma.user.create({
    data: { email: body.email, passwordHash },
    select: { id: true, email: true },
  });

  return user;
}

export async function login(body: LoginBody): Promise<TokenPair> {
  const user = await prisma.user.findUnique({ where: { email: body.email } });

  // Use a constant-time comparison for both "user not found" and "wrong
  // password" to prevent user-enumeration via timing attacks.
  const dummyHash =
    '$argon2id$v=19$m=65536,t=3,p=1$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
  const passwordHash = user?.passwordHash ?? dummyHash;
  const valid = await verifyPassword(passwordHash, body.password);

  if (!user || !valid) {
    throw new UnauthorizedError('Invalid email or password');
  }

  const { jwt, hash, expiresAt } = makeRefreshTokenPair(user.id);

  await prisma.refreshToken.create({
    data: { userId: user.id, tokenHash: hash, expiresAt },
  });

  return {
    accessToken: signAccessToken({ sub: user.id, email: user.email }),
    refreshToken: jwt,
  };
}

export async function refresh(rawRefreshJwt: string): Promise<TokenPair> {
  // 1. Verify JWT signature (throws UnauthorizedError if invalid/expired)
  const payload = verifyRefreshToken(rawRefreshJwt);

  // 2. Hash the jti to look up in DB
  const tokenHash = hashRefreshToken(payload.jti);

  const stored = await prisma.refreshToken.findUnique({ where: { tokenHash } });

  if (!stored) {
    throw new UnauthorizedError('Refresh token not found');
  }

  if (stored.revokedAt !== null) {
    // Token reuse detected — revoke the whole chain is a future hardening step.
    throw new UnauthorizedError('Refresh token has been revoked');
  }

  if (stored.expiresAt < new Date()) {
    throw new UnauthorizedError('Refresh token has expired');
  }

  // 3. Fetch user for the new access token
  const user = await prisma.user.findUniqueOrThrow({ where: { id: stored.userId } });

  // 4. Issue new tokens
  const newTokenData = makeRefreshTokenPair(user.id);

  // 5. Atomically revoke old + store new (transaction for consistency)
  await prisma.$transaction(async (tx) => {
    const newRecord = await tx.refreshToken.create({
      data: {
        userId: user.id,
        tokenHash: newTokenData.hash,
        expiresAt: newTokenData.expiresAt,
      },
    });

    await tx.refreshToken.update({
      where: { id: stored.id },
      data: {
        revokedAt: new Date(),
        replacedByTokenId: newRecord.id,
      },
    });
  });

  return {
    accessToken: signAccessToken({ sub: user.id, email: user.email }),
    refreshToken: newTokenData.jwt,
  };
}

export async function logout(rawRefreshJwt: string): Promise<void> {
  let tokenHash: string;

  try {
    const payload = verifyRefreshToken(rawRefreshJwt);
    tokenHash = hashRefreshToken(payload.jti);
  } catch {
    // If the JWT is invalid/expired we still want logout to "succeed"
    // from the client's perspective — just return quietly.
    return;
  }

  await prisma.refreshToken.updateMany({
    where: { tokenHash, revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

export async function getMe(userId: string) {
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: userId },
    select: { id: true, email: true, createdAt: true },
  });
  return user;
}
