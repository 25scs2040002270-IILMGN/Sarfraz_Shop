import { Router } from 'express';
import {
  adjustInventoryStock,
  createInventoryProduct,
  deleteInventoryProduct,
  getInventoryHistory,
  listInventory,
  updateInventoryProduct,
} from '../controllers/inventory.controller.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();
router.use(requireAuth);

router.get('/', listInventory);
router.get('/history', getInventoryHistory);
router.get('/:id/history', getInventoryHistory);
router.post('/', createInventoryProduct);
router.put('/:id', updateInventoryProduct);
router.post('/:id/adjust', adjustInventoryStock);
router.delete('/:id', deleteInventoryProduct);

export default router;
