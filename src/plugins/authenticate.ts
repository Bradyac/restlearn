/**
 * authenticate.ts — Fastify decorator that verifies the access token.
 *
 * Registers `fastify.authenticate` — a preHandler hook that:
 *   1. Reads the Authorization: Bearer <token> header
 *   2. Verifies and decodes the JWT
 *   3. Attaches the payload to request.user
 *
 * Usage in a route:
 *   { preHandler: [fastify.authenticate] }
 *
 * We decorate the Fastify instance and the Request type so TypeScript knows
 * about request.user throughout the codebase.
 */
import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import fp from 'fastify-plugin';
import { verifyAccessToken, type AccessTokenPayload } from '../lib/token.js';
import { UnauthorizedError } from '../lib/errors.js';

// Extend FastifyRequest to include our user payload
// AccessTokenPayload | null: null before authenticate runs, payload after.
declare module 'fastify' {
  interface FastifyRequest {
    user: AccessTokenPayload;
  }
}

async function authenticatePlugin(app: FastifyInstance) {
  // Fastify v5 requires the initial decorator value to match the type.
  // We use a getter/setter pair that starts as null (pre-auth) and is
  // populated by the authenticate preHandler.
  app.decorateRequest<AccessTokenPayload>('user', {
    getter() {
      return null as unknown as AccessTokenPayload;
    },
  });

  // The authenticate function is exposed as fastify.authenticate
  app.decorate(
    'authenticate',
    async function authenticate(request: FastifyRequest, _reply: FastifyReply) {
      const authHeader = request.headers.authorization;

      if (!authHeader || !authHeader.startsWith('Bearer ')) {
        throw new UnauthorizedError('Missing or malformed Authorization header');
      }

      const token = authHeader.slice(7); // Remove "Bearer "
      // verifyAccessToken throws UnauthorizedError on failure
      request.user = verifyAccessToken(token);
    },
  );
}

// Extend FastifyInstance type for the decorator
declare module 'fastify' {
  interface FastifyInstance {
    authenticate: (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
  }
}

export default fp(authenticatePlugin, { name: 'authenticate' });
