import type { NextFunction, Request, Response } from 'express';

interface Bucket {
  count: number;
  resetAt: number;
}

const buckets = new Map<string, Bucket>();

export function createRateLimiter(maxRequests: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const now = Date.now();
    const existing = buckets.get(ip);

    if (!existing || now >= existing.resetAt) {
      buckets.set(ip, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }

    if (existing.count >= maxRequests) {
      const retrySeconds = Math.ceil((existing.resetAt - now) / 1000);
      res.setHeader('Retry-After', String(retrySeconds));
      res.status(429).json({
        error: `Too many login attempts. Please wait ${retrySeconds} seconds and try again.`,
      });
      return;
    }

    existing.count += 1;
    next();
  };
}
