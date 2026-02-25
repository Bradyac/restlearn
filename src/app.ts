/**
 * app.ts — Fastify application factory.
 *
 * buildApp() creates and configures the Fastify instance without listening.
 * This separation makes the app fully testable via fastify.inject() without
 * needing a real network port.
 *
 * Plugin registration order matters in Fastify:
 *   1. Core plugins (request-id, error handler)
 *   2. Feature plugins (rate limit, authenticate)
 *   3. Routes (auth, tasks, me)
 */
import { randomUUID } from 'crypto';
import Fastify, { type FastifyInstance } from 'fastify';
import { config } from './lib/config.js';

// Plugins
import errorHandlerPlugin from './plugins/errorHandler.js';
import requestIdPlugin from './plugins/requestId.js';
import rateLimitPlugin from './plugins/rateLimit.js';
import authenticatePlugin from './plugins/authenticate.js';

// Routes
import { authRoutes } from './modules/auth/auth.routes.js';
import { tasksRoutes } from './modules/tasks/tasks.routes.js';
import { getMe } from './modules/auth/auth.service.js';
import { UnauthorizedError } from './lib/errors.js';
import fp from 'fastify-plugin';

export async function buildApp(): Promise<FastifyInstance> {
  const app = Fastify({
    // Pino logger — structured JSON in production, pretty in dev
    logger: {
      level: config.NODE_ENV === 'test' ? 'silent' : 'info',
      ...(config.NODE_ENV === 'development'
        ? {
            transport: {
              target: 'pino-pretty',
              options: { colorize: true, translateTime: 'HH:MM:ss', ignore: 'pid,hostname' },
            },
          }
        : {}),
    },
    // Use the request-id plugin's UUID, not Fastify's default counter
    genReqId: () => randomUUID(),
    ajv: {
      customOptions: {
        // Allow unknown formats (e.g. 'email') without erroring
        strict: 'log',
        formats: { email: true },
      },
    },
  });

  // ── Core plugins ────────────────────────────────────────────────────────────
  await app.register(requestIdPlugin);
  await app.register(errorHandlerPlugin);

  // ── Feature plugins ─────────────────────────────────────────────────────────
  await app.register(rateLimitPlugin);
  await app.register(authenticatePlugin);

  // ── Routes ──────────────────────────────────────────────────────────────────

  // Health check — no auth, no rate limit
  app.get('/health', async () => ({ status: 'ok', timestamp: new Date().toISOString() }));

  // Auth routes at /auth/*
  await app.register(
    fp(async (instance) => {
      await instance.register(authRoutes, { prefix: '/auth' });
    }),
  );

  // GET /me — access token required
  app.get(
    '/me',
    { preHandler: [app.authenticate] },
    async (req, reply) => {
      if (!req.user?.sub) throw new UnauthorizedError();
      const user = await getMe(req.user.sub);
      return reply.send({ user });
    },
  );

  // Task routes at /tasks/*
  await app.register(
    fp(async (instance) => {
      await instance.register(tasksRoutes, { prefix: '/tasks' });
    }),
  );

  return app;
}
