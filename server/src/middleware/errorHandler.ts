import type { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';

export class AppError extends Error {
  statusCode: number;

  constructor(statusCode: number, message: string) {
    super(message);
    this.statusCode = statusCode;
  }
}

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction
): void {
  if (err instanceof ZodError) {
    res.status(400).json({
      error: 'Validation error',
      details: err.errors.map((e) => ({
        path: e.path.join('.'),
        message: e.message,
      })),
    });
    return;
  }

  if (err instanceof AppError) {
    res.status(err.statusCode).json({ error: err.message });
    return;
  }

  const pgErr = err as { code?: string; detail?: string; message?: string };
  if (pgErr?.code === '23505') {
    res.status(409).json({
      error: 'A record with this value already exists.',
      detail: pgErr.detail,
    });
    return;
  }
  if (pgErr?.code === '23503') {
    res.status(400).json({
      error: 'Referenced record does not exist or is in use.',
      detail: pgErr.detail,
    });
    return;
  }

  console.error('Unhandled server error:', err);
  res.status(500).json({
    error: 'Internal server error',
  });
}
