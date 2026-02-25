/**
 * errorHandler.ts — Central error handler plugin.
 *
 * All errors thrown inside route handlers bubble up here.
 * Rules:
 *   - AppError subclasses → use their statusCode + code
 *   - Fastify validation errors (FST_ERR_VALIDATION) → 400
 *   - Everything else → 500, no internal details leaked to client
 *
 * The requestId from the incoming request is echoed back so logs and
 * client errors can be correlated.
 */
import type { FastifyInstance, FastifyError } from 'fastify';
import fp from 'fastify-plugin';
import { AppError } from '../lib/errors.js';

async function errorHandlerPlugin(app: FastifyInstance) {
  app.setErrorHandler((error: FastifyError | AppError | Error, request, reply) => {
    const requestId = request.id;

    // ── AppError (our typed errors) ───────────────────────────────────────
    if (error instanceof AppError) {
      return reply.status(error.statusCode).send({
        statusCode: error.statusCode,
        code: error.code,
        message: error.message,
        requestId,
      });
    }

    // ── Fastify built-in validation error ─────────────────────────────────
    // Fastify throws this when JSON Schema validation fails on a request.
    const fastifyError = error as FastifyError;
    if (fastifyError.validation) {
      return reply.status(400).send({
        statusCode: 400,
        code: 'VALIDATION_ERROR',
        message: 'Request validation failed',
        details: fastifyError.validation,
        requestId,
      });
    }

    // ── Prisma unique constraint violation → 409 ──────────────────────────
    // Prisma error codes: https://www.prisma.io/docs/reference/api-reference/error-reference
    if ((error as { code?: string }).code === 'P2002') {
      return reply.status(409).send({
        statusCode: 409,
        code: 'CONFLICT',
        message: 'A record with that value already exists',
        requestId,
      });
    }

    // ── Unexpected errors → 500 ───────────────────────────────────────────
    // Log the full error server-side but never send stack traces to client.
    request.log.error({ err: error, requestId }, 'Unhandled error');

    return reply.status(500).send({
      statusCode: 500,
      code: 'INTERNAL_SERVER_ERROR',
      message: 'An unexpected error occurred',
      requestId,
    });
  });
}

export default fp(errorHandlerPlugin, { name: 'error-handler' });
