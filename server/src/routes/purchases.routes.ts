import { Router } from 'express';
import {
  createPurchase,
  listPurchases,
  recordPurchasePayment,
} from '../controllers/purchases.controller.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();
router.use(requireAuth);

router.get('/', listPurchases);
router.post('/', createPurchase);
router.post('/:id/payments', recordPurchasePayment);

export default router;
