/**
 * rateLimit.ts — Register @fastify/rate-limit for opt-in use on auth routes.
 *
 * With global: false, only routes that explicitly set
 *   routeOptions.config.rateLimit = { max, timeWindow }
 * are throttled. Auth routes do this via RATE_LIMIT_ROUTE_CONFIG in auth.routes.ts.
 *
 * In production you'd want a Redis store so limits survive restarts and
 * work across multiple server instances (see docs/future-upgrades.md).
 */
import type { FastifyInstance } from 'fastify';
import rateLimit from '@fastify/rate-limit';
import fp from 'fastify-plugin';
import { config } from '../lib/config.js';

async function rateLimitPlugin(app: FastifyInstance) {
  await app.register(rateLimit, {
    global: false,
    max: config.RATE_LIMIT_MAX,
    timeWindow: config.RATE_LIMIT_WINDOW_MS,
    errorResponseBuilder: (_req, context) => ({
      statusCode: 429,
      code: 'RATE_LIMITED',
      message: `Too many requests. Try again in ${Math.ceil(context.ttl / 1000)} seconds.`,
    }),
  });
}

export default fp(rateLimitPlugin, { name: 'rate-limit' });
