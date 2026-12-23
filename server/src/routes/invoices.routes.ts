import { Router } from 'express';
import {
  convertReceiptToBill,
  createInvoice,
  downloadInvoicePdf,
  getInvoiceById,
  listInvoices,
  recordInvoicePayment,
  updateInvoice,
} from '../controllers/invoices.controller.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();
router.use(requireAuth);

router.get('/', listInvoices);
router.post('/', createInvoice);
router.get('/:id', getInvoiceById);
router.put('/:id', updateInvoice);
router.post('/:id/convert-to-bill', convertReceiptToBill);
router.post('/:id/payments', recordInvoicePayment);
router.get('/:id/pdf', downloadInvoicePdf);

export default router;
