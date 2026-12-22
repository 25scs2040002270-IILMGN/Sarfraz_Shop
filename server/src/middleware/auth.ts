import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { query } from '../db/pool.js';

export interface AuthUser {
  id: number;
  fullName: string;
  username: string;
  email: string;
  role: 'owner';
}

export interface AuthenticatedRequest extends Request {
  user?: AuthUser;
}

interface JwtPayload {
  sub: string;
  username: string;
  role: string;
}

export function signAuthToken(user: AuthUser): string {
  const payload: JwtPayload = {
    sub: String(user.id),
    username: user.username,
    role: user.role,
  };
  return jwt.sign(payload, env.jwtSecret, {
    expiresIn: env.jwtExpiresIn as jwt.SignOptions['expiresIn'],
  });
}

export function getAuthCookieOptions() {
  return {
    httpOnly: true,
    sameSite: env.cookieSameSite,
    secure: env.cookieSecure || env.cookieSameSite === 'none',
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: '/',
  };
}

export async function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const cookieToken = req.cookies?.[env.cookieName] as string | undefined;
    const authHeader = req.headers.authorization;
    const bearerToken =
      authHeader && authHeader.startsWith('Bearer ')
        ? authHeader.slice(7).trim()
        : undefined;

    const token = cookieToken || bearerToken;
    if (!token) {
      res.status(401).json({ error: 'Authentication required. Please log in.' });
      return;
    }

    const decoded = jwt.verify(token, env.jwtSecret) as JwtPayload;
    const userId = Number(decoded.sub);
    if (!Number.isInteger(userId) || userId <= 0) {
      res.status(401).json({ error: 'Invalid authentication session.' });
      return;
    }

    const result = await query<{
      id: number;
      full_name: string;
      username: string;
      email: string;
      role: 'owner';
      is_active: boolean;
    }>(
      'SELECT id, full_name, username, email, role, is_active FROM users WHERE id = $1 LIMIT 1',
      [userId]
    );

    const userRow = result.rows[0];
    if (!userRow || !userRow.is_active) {
      res.status(401).json({ error: 'Account not found or inactive.' });
      return;
    }

    req.user = {
      id: userRow.id,
      fullName: userRow.full_name,
      username: userRow.username,
      email: userRow.email,
      role: userRow.role,
    };
    next();
  } catch {
    res.status(401).json({ error: 'Session expired or invalid. Please log in again.' });
  }
}
