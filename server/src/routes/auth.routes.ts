import { Router } from 'express';
import {
  changePassword,
  getCurrentUser,
  login,
  logout,
} from '../controllers/auth.controller.js';
import { requireAuth } from '../middleware/auth.js';
import { createRateLimiter } from '../middleware/rateLimit.js';

const router = Router();
const loginLimiter = createRateLimiter(20, 15 * 60 * 1000);

router.post('/login', loginLimiter, login);
router.post('/logout', logout);
router.get('/me', requireAuth, getCurrentUser);
router.post('/change-password', requireAuth, changePassword);

export default router;
