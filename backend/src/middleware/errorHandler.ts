import { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import { env } from '../config/env';

export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly details?: unknown;

  constructor(message: string, statusCode = 500, code = 'INTERNAL_ERROR', details?: unknown) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<void>
) {
  return (req: Request, res: Response, next: NextFunction): void => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

export function notFoundHandler(req: Request, res: Response): void {
  res.status(404).json({
    error: 'NOT_FOUND',
    message: `Route ${req.method} ${req.originalUrl} does not exist`,
  });
}

export function errorHandler(
  err: Error & { statusCode?: number; code?: string; details?: unknown },
  _req: Request,
  res: Response,
  _next: NextFunction
): void {
  if (err instanceof ZodError) {
    res.status(400).json({
      error: 'VALIDATION_ERROR',
      message: 'Request validation failed',
      details: err.errors.map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message,
      })),
    });
    return;
  }

  // PostgreSQL unique violation / foreign key errors
  if (err.code === '23505') {
    res.status(409).json({
      error: 'CONFLICT',
      message: 'A record with that unique value already exists.',
    });
    return;
  }

  if (err.code === '23503') {
    res.status(400).json({
      error: 'INVALID_REFERENCE',
      message: 'Referenced department, user, or asset record does not exist.',
    });
    return;
  }

  if (err.code === '23514') {
    res.status(400).json({
      error: 'CONSTRAINT_VIOLATION',
      message: 'Input violates database integrity constraints.',
    });
    return;
  }

  const statusCode = err instanceof AppError ? err.statusCode : err.statusCode || 500;
  const code = err instanceof AppError ? err.code : err.code || 'INTERNAL_ERROR';

  if (statusCode >= 500) {
    console.error('[API Error]', err);
  }

  res.status(statusCode).json({
    error: code,
    message: err.message || 'An unexpected server error occurred.',
    ...(err.details ? { details: err.details } : {}),
    ...(env.nodeEnv !== 'production' && statusCode >= 500 ? { stack: err.stack } : {}),
  });
}
