import type { Context } from 'hono';
import { ZodError } from 'zod';
import { AppError } from '../lib/errors.js';

/**
 * Hono onError handler — registered via `app.onError(onErrorHandler)`.
 * This replaces Hono's internal error handler in the compose chain so that
 * AppError and ZodError instances are properly converted to structured responses.
 */
export function onErrorHandler(err: Error | unknown, c: Context): Response {
  if (err instanceof AppError) {
    return c.json(
      { error: { code: err.code, message: err.message, details: err.details ?? null } },
      err.status as 400 | 401 | 403 | 404 | 409 | 500,
    );
  }
  if (err instanceof ZodError) {
    return c.json(
      {
        error: {
          code: 'validation_error',
          message: 'Invalid input',
          details: err.flatten(),
        },
      },
      400,
    );
  }
  // Check by shape for cross-module identity edge cases
  if (
    typeof err === 'object' &&
    err !== null &&
    'status' in err &&
    'code' in err &&
    'message' in err &&
    typeof (err as AppError).status === 'number' &&
    typeof (err as AppError).code === 'string'
  ) {
    const e = err as AppError;
    return c.json(
      { error: { code: e.code, message: e.message, details: (e as AppError).details ?? null } },
      e.status as 400 | 401 | 403 | 404 | 409 | 500,
    );
  }
  if (
    typeof err === 'object' &&
    err !== null &&
    'issues' in err &&
    Array.isArray((err as ZodError).issues) &&
    typeof (err as any).flatten === 'function'
  ) {
    const e = err as ZodError;
    return c.json(
      { error: { code: 'validation_error', message: 'Invalid input', details: e.flatten() } },
      400,
    );
  }
  console.error('[unhandled]', err);
  return c.json({ error: { code: 'internal_error', message: 'Internal server error' } }, 500);
}

// Keep the middleware export for backward compat if needed elsewhere
export { onErrorHandler as errorHandler };
