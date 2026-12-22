import type { NextFunction, Response } from 'express';
import { z } from 'zod';
import { pool, query } from '../db/pool.js';
import type { AuthenticatedRequest } from '../middleware/auth.js';
import { AppError } from '../middleware/errorHandler.js';

const expenseSchema = z.object({
  expenseDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Valid expense date is required'),
  category: z.string().trim().min(1, 'Category is required').max(80),
  title: z.string().trim().min(1, 'Expense description is required').max(180),
  amount: z.coerce.number().min(0.01, 'Amount must be greater than zero'),
  paymentMethod: z
    .enum(['cash', 'upi', 'card', 'bank_transfer', 'other'])
    .default('cash'),
  paidTo: z.string().trim().max(150).optional().default(''),
  referenceNo: z.string().trim().max(80).optional().default(''),
  notes: z.string().trim().max(400).optional().default(''),
});

export async function listExpenses(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const q = String(req.query.q || '').trim();
    const category = String(req.query.category || '').trim();
    const dateFrom = String(req.query.dateFrom || '').trim();
    const dateTo = String(req.query.dateTo || '').trim();

    const conditions: string[] = [];
    const params: unknown[] = [];

    if (q) {
      params.push(`%${q}%`);
      const idx = params.length;
      conditions.push(
        `(title ILIKE $${idx} OR category ILIKE $${idx} OR COALESCE(paid_to, '') ILIKE $${idx} OR COALESCE(notes, '') ILIKE $${idx})`
      );
    }

    if (category) {
      params.push(category);
      conditions.push(`category = $${params.length}`);
    }

    if (/^\d{4}-\d{2}-\d{2}$/.test(dateFrom)) {
      params.push(dateFrom);
      conditions.push(`expense_date >= $${params.length}::date`);
    }

    if (/^\d{4}-\d{2}-\d{2}$/.test(dateTo)) {
      params.push(dateTo);
      conditions.push(`expense_date <= $${params.length}::date`);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const [rowsRes, catsRes] = await Promise.all([
      query<{
        id: number;
        expense_date: string;
        category: string;
        title: string;
        amount: string;
        payment_method: string;
        paid_to: string | null;
        reference_no: string | null;
        notes: string | null;
        created_at: string;
      }>(
        `SELECT id, TO_CHAR(expense_date, 'YYYY-MM-DD') AS expense_date,
                category, title, amount, payment_method, paid_to, reference_no, notes, created_at
         FROM expenses
         ${whereClause}
         ORDER BY expense_date DESC, id DESC
         LIMIT 200`,
        params
      ),
      query<{ category: string }>(
        'SELECT DISTINCT category FROM expenses ORDER BY category ASC'
      ),
    ]);

    const items = rowsRes.rows.map((r) => ({
      id: r.id,
      expenseDate: r.expense_date,
      category: r.category,
      title: r.title,
      amount: Number(r.amount),
      paymentMethod: r.payment_method,
      paidTo: r.paid_to ?? '',
      referenceNo: r.reference_no ?? '',
      notes: r.notes ?? '',
      createdAt: r.created_at,
    }));

    res.json({
      items,
      totalAmount: Number(
        items.reduce((acc, item) => acc + item.amount, 0).toFixed(2)
      ),
      categories: catsRes.rows.map((c) => c.category),
    });
  } catch (err) {
    next(err);
  }
}

export async function createExpense(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const client = await pool.connect();
  try {
    const input = expenseSchema.parse(req.body);
    await client.query('BEGIN');

    const insertRes = await client.query<{ id: number }>(
      `INSERT INTO expenses (
         expense_date, category, title, amount, payment_method, paid_to, reference_no, notes, created_by
       ) VALUES ($1::date, $2, $3, $4, $5, $6, $7, $8, $9)
       RETURNING id`,
      [
        input.expenseDate,
        input.category,
        input.title,
        input.amount,
        input.paymentMethod,
        input.paidTo || null,
        input.referenceNo || null,
        input.notes || null,
        req.user?.id ?? null,
      ]
    );
    const expenseId = insertRes.rows[0].id;

    await client.query(
      `INSERT INTO audit_logs (entity_type, entity_id, action, summary, details, performed_by)
       VALUES ('expense', $1, 'created', $2, $3::jsonb, $4)`,
      [
        expenseId,
        `Recorded expense "${input.title}" (${input.category}) of ₹${input.amount}`,
        JSON.stringify(input),
        req.user?.id ?? null,
      ]
    );

    await client.query('COMMIT');
    res.status(201).json({
      message: 'Shop expense recorded successfully.',
      id: expenseId,
    });
  } catch (err) {
    await client.query('ROLLBACK');
    next(err);
  } finally {
    client.release();
  }
}

export async function updateExpense(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const client = await pool.connect();
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      throw new AppError(400, 'Invalid expense ID.');
    }
    const input = expenseSchema.parse(req.body);
    await client.query('BEGIN');

    const upd = await client.query(
      `UPDATE expenses
       SET expense_date = $1::date,
           category = $2,
           title = $3,
           amount = $4,
           payment_method = $5,
           paid_to = $6,
           reference_no = $7,
           notes = $8,
           updated_at = NOW()
       WHERE id = $9
       RETURNING id`,
      [
        input.expenseDate,
        input.category,
        input.title,
        input.amount,
        input.paymentMethod,
        input.paidTo || null,
        input.referenceNo || null,
        input.notes || null,
        id,
      ]
    );

    if (upd.rowCount === 0) {
      throw new AppError(404, 'Expense record not found.');
    }

    await client.query(
      `INSERT INTO audit_logs (entity_type, entity_id, action, summary, details, performed_by)
       VALUES ('expense', $1, 'updated', $2, $3::jsonb, $4)`,
      [
        id,
        `Updated expense #${id}: "${input.title}" (₹${input.amount})`,
        JSON.stringify(input),
        req.user?.id ?? null,
      ]
    );

    await client.query('COMMIT');
    res.json({ message: 'Expense updated successfully.' });
  } catch (err) {
    await client.query('ROLLBACK');
    next(err);
  } finally {
    client.release();
  }
}

export async function deleteExpense(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const client = await pool.connect();
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      throw new AppError(400, 'Invalid expense ID.');
    }
    await client.query('BEGIN');

    const del = await client.query<{ title: string; amount: string }>(
      'DELETE FROM expenses WHERE id = $1 RETURNING title, amount',
      [id]
    );
    if (del.rowCount === 0) {
      throw new AppError(404, 'Expense record not found.');
    }

    await client.query(
      `INSERT INTO audit_logs (entity_type, entity_id, action, summary, performed_by)
       VALUES ('expense', $1, 'deleted', $2, $3)`,
      [
        id,
        `Deleted expense "${del.rows[0].title}" (₹${Number(del.rows[0].amount)})`,
        req.user?.id ?? null,
      ]
    );

    await client.query('COMMIT');
    res.json({ message: 'Expense deleted.' });
  } catch (err) {
    await client.query('ROLLBACK');
    next(err);
  } finally {
    client.release();
  }
}
