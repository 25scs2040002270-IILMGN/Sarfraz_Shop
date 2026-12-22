import { Router } from 'express';
import { checkDatabaseConnection } from '../db/pool.js';

const router = Router();

router.get('/', async (_req, res) => {
  try {
    const dbOk = await checkDatabaseConnection();
    res.json({
      status: 'ok',
      database: dbOk ? 'connected' : 'disconnected',
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    res.status(503).json({
      status: 'error',
      database: 'disconnected',
      error: err instanceof Error ? err.message : 'Database connection error',
      timestamp: new Date().toISOString(),
    });
  }
});

export default router;
