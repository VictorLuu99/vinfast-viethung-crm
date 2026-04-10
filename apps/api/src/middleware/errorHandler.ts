import type { MiddlewareHandler } from 'hono';
import { ZodError } from 'zod';
import { AppError } from '../lib/errors.js';

export const errorHandler: MiddlewareHandler = async (c, next) => {
  try {
    await next();
  } catch (err) {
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
    console.error('[unhandled]', err);
    return c.json({ error: { code: 'internal_error', message: 'Internal server error' } }, 500);
  }
};
