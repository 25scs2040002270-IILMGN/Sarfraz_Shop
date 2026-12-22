import { Router } from 'express';
import { downloadPublicInvoicePdf } from '../controllers/invoices.controller.js';

const router = Router();

router.get('/invoices/:shareToken/pdf', downloadPublicInvoicePdf);

export default router;
