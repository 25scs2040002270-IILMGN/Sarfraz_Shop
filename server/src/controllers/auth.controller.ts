import type { NextFunction, Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { env } from '../config/env.js';
import { query } from '../db/pool.js';
import {
  type AuthenticatedRequest,
  getAuthCookieOptions,
  signAuthToken,
} from '../middleware/auth.js';
import { AppError } from '../middleware/errorHandler.js';

const loginSchema = z.object({
  identifier: z.string().trim().min(1, 'Username or email is required'),
  password: z.string().min(1, 'Password is required'),
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required'),
  newPassword: z
    .string()
    .min(8, 'New password must be at least 8 characters long')
    .max(128, 'Password is too long'),
});

export async function login(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { identifier, password } = loginSchema.parse(req.body);
    const normalized = identifier.toLowerCase();

    const result = await query<{
      id: number;
      full_name: string;
      username: string;
      email: string;
      password_hash: string;
      role: 'owner';
      is_active: boolean;
    }>(
      `SELECT id, full_name, username, email, password_hash, role, is_active
       FROM users
       WHERE LOWER(username) = $1 OR LOWER(email) = $1
       LIMIT 1`,
      [normalized]
    );

    const userRow = result.rows[0];
    if (!userRow || !userRow.is_active) {
      throw new AppError(401, 'Invalid username/email or password.');
    }

    const isPasswordValid = await bcrypt.compare(password, userRow.password_hash);
    if (!isPasswordValid) {
      throw new AppError(401, 'Invalid username/email or password.');
    }

    await query('UPDATE users SET last_login_at = NOW(), updated_at = NOW() WHERE id = $1', [
      userRow.id,
    ]);

    const user = {
      id: userRow.id,
      fullName: userRow.full_name,
      username: userRow.username,
      email: userRow.email,
      role: userRow.role,
    };

    const token = signAuthToken(user);
    res.cookie(env.cookieName, token, getAuthCookieOptions());
    res.json({ user });
  } catch (err) {
    next(err);
  }
}

export async function logout(_req: Request, res: Response): Promise<void> {
  res.clearCookie(env.cookieName, {
    httpOnly: true,
    sameSite: env.cookieSameSite,
    secure: env.cookieSecure || env.cookieSameSite === 'none',
    path: '/',
  });
  res.json({ message: 'Logged out successfully.' });
}

export async function getCurrentUser(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  res.json({ user: req.user });
}

export async function changePassword(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) {
      throw new AppError(401, 'Authentication required.');
    }
    const { currentPassword, newPassword } = changePasswordSchema.parse(req.body);

    const result = await query<{ password_hash: string }>(
      'SELECT password_hash FROM users WHERE id = $1 LIMIT 1',
      [req.user.id]
    );
    const userRow = result.rows[0];
    if (!userRow) {
      throw new AppError(404, 'Owner account not found.');
    }

    const matches = await bcrypt.compare(currentPassword, userRow.password_hash);
    if (!matches) {
      throw new AppError(400, 'Current password is incorrect.');
    }

    const nextHash = await bcrypt.hash(newPassword, 12);
    await query('UPDATE users SET password_hash = $1, updated_at = NOW() WHERE id = $2', [
      nextHash,
      req.user.id,
    ]);

    res.json({ message: 'Password updated successfully.' });
  } catch (err) {
    next(err);
  }
}
