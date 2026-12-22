import { Router } from 'express';
import {
  createDropdownItem,
  deleteDropdownItem,
  getAllDropdowns,
  getPublicShopInfo,
  getSettings,
  updateDropdownItem,
  updateSettings,
} from '../controllers/settings.controller.js';
import {
  clearDemoData,
  getDemoDataStatus,
  loadThreeMonthDemoData,
} from '../controllers/demoData.controller.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();

router.get('/public', getPublicShopInfo);

router.use(requireAuth);
router.get('/', getSettings);
router.put('/', updateSettings);
router.get('/demo-data/status', getDemoDataStatus);
router.post('/demo-data/load', loadThreeMonthDemoData);
router.delete('/demo-data/clear', clearDemoData);
router.get('/dropdowns', getAllDropdowns);
router.post('/dropdowns/:kind', createDropdownItem);
router.patch('/dropdowns/:kind/:id', updateDropdownItem);
router.delete('/dropdowns/:kind/:id', deleteDropdownItem);

export default router;
