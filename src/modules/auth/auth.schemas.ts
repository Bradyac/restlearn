/**
 * auth.schemas.ts — Zod schemas for auth request/response bodies.
 *
 * These are used in two ways:
 *   1. Zod validates the parsed request body in the route handler.
 *   2. The JSON Schema equivalents (converted via zod-to-json-schema or written
 *      manually) are passed to Fastify's `schema.body` option for fast
 *      serialisation and early rejection.
 *
 * We keep both in this file so they stay in sync.
 */
import { z } from 'zod';

// ── Register ──────────────────────────────────────────────────────────────────

export const RegisterBodySchema = z.object({
  email: z.string().email('Must be a valid email address'),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .max(128, 'Password must be at most 128 characters'),
});

export type RegisterBody = z.infer<typeof RegisterBodySchema>;

// ── Login ─────────────────────────────────────────────────────────────────────

export const LoginBodySchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

export type LoginBody = z.infer<typeof LoginBodySchema>;

// ── Refresh ───────────────────────────────────────────────────────────────────

export const RefreshBodySchema = z.object({
  refreshToken: z.string().min(1, 'refreshToken is required'),
});

export type RefreshBody = z.infer<typeof RefreshBodySchema>;

// ── Logout ────────────────────────────────────────────────────────────────────

export const LogoutBodySchema = z.object({
  refreshToken: z.string().min(1, 'refreshToken is required'),
});

export type LogoutBody = z.infer<typeof LogoutBodySchema>;

// ── Fastify JSON Schema (for request body fast-path validation) ───────────────
// Fastify validates these before the handler runs — cheaper than Zod for
// simple structural checks; Zod handles business-level validation on top.

export const registerJsonSchema = {
  body: {
    type: 'object',
    required: ['email', 'password'],
    properties: {
      email: { type: 'string', format: 'email' },
      password: { type: 'string', minLength: 8, maxLength: 128 },
    },
    additionalProperties: false,
  },
};

export const loginJsonSchema = {
  body: {
    type: 'object',
    required: ['email', 'password'],
    properties: {
      email: { type: 'string' },
      password: { type: 'string', minLength: 1 },
    },
    additionalProperties: false,
  },
};

export const refreshJsonSchema = {
  body: {
    type: 'object',
    required: ['refreshToken'],
    properties: {
      refreshToken: { type: 'string', minLength: 1 },
    },
    additionalProperties: false,
  },
};

export const logoutJsonSchema = {
  body: {
    type: 'object',
    required: ['refreshToken'],
    properties: {
      refreshToken: { type: 'string', minLength: 1 },
    },
    additionalProperties: false,
  },
};
