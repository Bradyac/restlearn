/**
 * requestId.ts — Attach a unique request ID to every request.
 *
 * Fastify generates an ID automatically (1, 2, 3…) which resets on restart.
 * We override this with a UUID so IDs are unique across restarts and can be
 * correlated in logs, monitoring, and error responses.
 *
 * The ID is also echoed in the X-Request-Id response header so clients can
 * include it in bug reports.
 */
import { randomUUID } from 'crypto';
import type { FastifyInstance } from 'fastify';
import fp from 'fastify-plugin';

async function requestIdPlugin(app: FastifyInstance) {
  // Override Fastify's default request ID generator
  app.addHook('onRequest', async (request, reply) => {
    // Honour an incoming X-Request-Id header (e.g. from a load balancer)
    const incoming = request.headers['x-request-id'];
    const id = typeof incoming === 'string' && incoming.length > 0 ? incoming : randomUUID();

    // Fastify exposes request.id — we cast to override it
    (request as { id: string }).id = id;
    reply.header('X-Request-Id', id);
  });
}

export default fp(requestIdPlugin, { name: 'request-id' });
