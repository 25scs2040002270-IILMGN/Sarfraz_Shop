import path from 'node:path';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcryptjs';
import { env } from '../config/env.js';
import { pool } from './pool.js';
import { ensurePostgresRunning, stopEmbeddedPostgres } from './embedded.js';
import { runMigrations } from './migrate.js';

const __filename = fileURLToPath(import.meta.url);

export async function runSeed(): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // 1. Seed single owner account if none exists
    const existingUsers = await client.query<{ id: number }>(
      'SELECT id FROM users LIMIT 1'
    );
    if (existingUsers.rowCount === 0) {
      const passwordHash = await bcrypt.hash(env.ownerPassword, 12);
      await client.query(
        `INSERT INTO users (full_name, username, email, password_hash, role)
         VALUES ($1, $2, $3, $4, 'owner')`,
        [env.ownerName, env.ownerUsername.toLowerCase(), env.ownerEmail.toLowerCase(), passwordHash]
      );
      console.log(`Seeded owner account (${env.ownerUsername})`);
    }

    // 2. Seed default shop settings if none exists
    const existingSettings = await client.query<{ id: number }>(
      'SELECT id FROM shop_settings LIMIT 1'
    );
    if (existingSettings.rowCount === 0) {
      await client.query(
        `INSERT INTO shop_settings (
          shop_name,
          shop_address,
          is_gst_registered,
          gstin,
          default_gst_rate,
          invoice_prefix,
          next_invoice_number,
          invoice_title,
          invoice_terms,
          invoice_footer_note,
          default_low_stock_threshold,
          currency_symbol
        ) VALUES ($1, $2, FALSE, '', 0, 'ST', 1, 'CASH MEMO / BILL', $3, $4, 5, '₹')`,
        [
          'SARFRAZ Tyres Resole and Repair Shop',
          'Sir Sayyad Colony, Ramgarh, Jharkhand, India.',
          'Thank you for choosing SARFRAZ Tyres Resole and Repair Shop.',
          'Non-GST Bill. Please verify tyre & repair work before leaving.',
        ]
      );
      console.log('Seeded default shop settings.');
    }

    // 3. Seed configurable dropdown lookup options (NOT business transactions)
    const defaultCategories = [
      'Bike',
      'Car',
      'Other',
      'Two-Wheeler',
      'Three-Wheeler / Auto',
      'Car / SUV',
      'Light Commercial (LCV)',
      'Truck / Bus',
      'Tractor / OTR',
    ];
    for (const name of defaultCategories) {
      await client.query(
        `INSERT INTO tyre_categories (name) VALUES ($1) ON CONFLICT (name) DO NOTHING`,
        [name]
      );
    }

    const defaultTypes = [
      'Tubeless',
      'Tube Type',
      'Tube',
      'Radial',
      'Bias / Nylon',
      'Other',
      'New',
      'Resoled',
      'Used / Second-Hand',
      'Tube & Flap',
    ];
    for (const name of defaultTypes) {
      await client.query(
        `INSERT INTO tyre_types (name) VALUES ($1) ON CONFLICT (name) DO NOTHING`,
        [name]
      );
    }

    const defaultBrands = [
      'MRF',
      'CEAT',
      'Apollo',
      'Michelin',
      'Bridgestone',
      'Other',
      'JK Tyre',
      'TVS Eurogrip',
    ];
    for (const name of defaultBrands) {
      await client.query(
        `INSERT INTO tyre_brands (name) VALUES ($1) ON CONFLICT (name) DO NOTHING`,
        [name]
      );
    }

    const defaultSizes = [
      '90/90-18',
      '100/90-17',
      '80/100-18',
      '185/65 R15',
      '195/55 R16',
      'Other',
      '90/90-12',
      '165/80 R14',
      '10.00-20',
      '295/80 R22.5',
    ];
    for (const name of defaultSizes) {
      await client.query(
        `INSERT INTO tyre_sizes (name) VALUES ($1) ON CONFLICT (name) DO NOTHING`,
        [name]
      );
    }

    const defaultJobs: Array<{ name: string; category: string; price: number }> = [
      { name: 'Tyre Reselling', category: 'tyre_sale', price: 0 },
      { name: 'Tyre Resoling', category: 'tyre_resole', price: 0 },
      { name: 'Puncture Repair', category: 'tyre_repair', price: 0 },
      { name: 'Tube Replacement', category: 'tyre_repair', price: 0 },
      { name: 'Tyre Fitting', category: 'other_service', price: 0 },
      { name: 'Wheel Balancing', category: 'other_service', price: 0 },
      { name: 'Wheel Alignment', category: 'other_service', price: 0 },
      { name: 'Tyre Rotation', category: 'other_service', price: 0 },
      { name: 'Other', category: 'other_service', price: 0 },
      { name: 'Tubeless Puncture Repair', category: 'tyre_repair', price: 0 },
      { name: 'Tube Puncture Patching', category: 'tyre_repair', price: 0 },
      { name: 'Tyre Resole / Retreading', category: 'tyre_resole', price: 0 },
      { name: 'Sidewall / Cut Repair', category: 'tyre_repair', price: 0 },
      { name: 'Valve Replacement & Air Check', category: 'other_service', price: 0 },
      { name: 'Tyre Mounting / Fitting', category: 'other_service', price: 0 },
    ];
    for (const job of defaultJobs) {
      await client.query(
        `INSERT INTO job_service_types (name, service_category, default_price)
         VALUES ($1, $2, $3) ON CONFLICT (name) DO NOTHING`,
        [job.name, job.category, job.price]
      );
    }

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);
if (isMain) {
  ensurePostgresRunning()
    .then(() => runMigrations())
    .then(() => runSeed())
    .then(() => {
      console.log('Database seeding completed successfully.');
    })
    .catch((err) => {
      console.error('Seeding failed:', err);
      process.exitCode = 1;
    })
    .finally(async () => {
      await pool.end();
      await stopEmbeddedPostgres();
      process.exit(process.exitCode ?? 0);
    });
}
