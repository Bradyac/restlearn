/**
 * password.ts — Password hashing with Argon2id.
 *
 * Argon2id is the OWASP-recommended algorithm (2023+). It is memory-hard,
 * resisting GPU and ASIC brute-force attacks. The default parameters below
 * are conservative for a server with 512 MB RAM; tune for your hardware.
 *
 * Why not bcrypt?
 *   bcrypt is limited to 72-byte passwords and uses CPU-only hardness.
 *   Argon2id is newer, supports longer passwords, and is memory-hard.
 */
import argon2 from 'argon2';

const ARGON2_OPTIONS: argon2.Options = {
  type: argon2.argon2id,
  memoryCost: 65536, // 64 MB
  timeCost: 3, // 3 iterations
  parallelism: 1,
};

export async function hashPassword(plaintext: string): Promise<string> {
  return argon2.hash(plaintext, ARGON2_OPTIONS);
}

export async function verifyPassword(hash: string, plaintext: string): Promise<boolean> {
  return argon2.verify(hash, plaintext);
}
