import { Router } from 'express';
import { exportReport, getReportPreview } from '../controllers/reports.controller.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();
router.use(requireAuth);

router.get('/:type', getReportPreview);
router.get('/:type/export', exportReport);

export default router;
