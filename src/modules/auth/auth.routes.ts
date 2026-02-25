/**
 * auth.routes.ts — Route definitions for authentication.
 *
 * Each handler is intentionally thin:
 *   1. Parse / validate the body (Zod)
 *   2. Call the service
 *   3. Return the result
 *
 * RATE_LIMIT_ROUTE_CONFIG opts these routes into the rate limiter registered
 * in src/plugins/rateLimit.ts by providing an explicit rateLimit config object.
 */
import type { FastifyInstance } from 'fastify';
import {
  RegisterBodySchema,
  LoginBodySchema,
  RefreshBodySchema,
  LogoutBodySchema,
  registerJsonSchema,
  loginJsonSchema,
  refreshJsonSchema,
  logoutJsonSchema,
} from './auth.schemas.js';
import * as authService from './auth.service.js';
import { ValidationError } from '../../lib/errors.js';
import { config } from '../../lib/config.js';

// Provides explicit rate limit values so @fastify/rate-limit applies to these routes.
const RATE_LIMIT_ROUTE_CONFIG = {
  config: {
    rateLimit: {
      max: config.RATE_LIMIT_MAX,
      timeWindow: config.RATE_LIMIT_WINDOW_MS,
    },
  },
};

export async function authRoutes(app: FastifyInstance) {
  // POST /auth/register
  app.post(
    '/register',
    { schema: registerJsonSchema, ...RATE_LIMIT_ROUTE_CONFIG },
    async (req, reply) => {
      const body = RegisterBodySchema.safeParse(req.body);
      if (!body.success) throw new ValidationError(body.error.issues[0]?.message);

      const user = await authService.register(body.data);
      return reply.status(201).send({ user });
    },
  );

  // POST /auth/login
  app.post(
    '/login',
    { schema: loginJsonSchema, ...RATE_LIMIT_ROUTE_CONFIG },
    async (req, reply) => {
      const body = LoginBodySchema.safeParse(req.body);
      if (!body.success) throw new ValidationError(body.error.issues[0]?.message);

      const tokens = await authService.login(body.data);
      return reply.send(tokens);
    },
  );

  // POST /auth/refresh
  app.post(
    '/refresh',
    { schema: refreshJsonSchema, ...RATE_LIMIT_ROUTE_CONFIG },
    async (req, reply) => {
      const body = RefreshBodySchema.safeParse(req.body);
      if (!body.success) throw new ValidationError(body.error.issues[0]?.message);

      const tokens = await authService.refresh(body.data.refreshToken);
      return reply.send(tokens);
    },
  );

  // POST /auth/logout
  app.post(
    '/logout',
    { schema: logoutJsonSchema, ...RATE_LIMIT_ROUTE_CONFIG },
    async (req, reply) => {
      const body = LogoutBodySchema.safeParse(req.body);
      if (!body.success) throw new ValidationError(body.error.issues[0]?.message);

      await authService.logout(body.data.refreshToken);
      return reply.status(204).send();
    },
  );
}
