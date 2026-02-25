/**
 * errors.ts — Typed application error hierarchy.
 *
 * Each error class carries an HTTP status code and a stable `code` string.
 * The central error handler in src/plugins/errorHandler.ts converts these
 * into consistent JSON responses.
 *
 * Usage in a service:
 *   throw new NotFoundError('Task not found');
 *   throw new ConflictError('Email already registered');
 */

export class AppError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'AppError';
  }
}

/** 400 — Request body or query params failed validation */
export class ValidationError extends AppError {
  constructor(message = 'Validation failed') {
    super(400, 'VALIDATION_ERROR', message);
  }
}

/** 401 — Missing, expired, or invalid token */
export class UnauthorizedError extends AppError {
  constructor(message = 'Unauthorized') {
    super(401, 'UNAUTHORIZED', message);
  }
}

/** 403 — Authenticated but not allowed (e.g. accessing another user's task) */
export class ForbiddenError extends AppError {
  constructor(message = 'Forbidden') {
    super(403, 'FORBIDDEN', message);
  }
}

/** 404 — Resource does not exist */
export class NotFoundError extends AppError {
  constructor(message = 'Not found') {
    super(404, 'NOT_FOUND', message);
  }
}

/** 409 — Uniqueness conflict (e.g. duplicate email) */
export class ConflictError extends AppError {
  constructor(message = 'Conflict') {
    super(409, 'CONFLICT', message);
  }
}
