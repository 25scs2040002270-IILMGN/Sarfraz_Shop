import crypto from 'node:crypto';
import type { NextFunction, Response } from 'express';
import { pool, query } from '../db/pool.js';
import type { AuthenticatedRequest } from '../middleware/auth.js';
import { AppError } from '../middleware/errorHandler.js';

function daysAgoIso(daysAgo: number): string {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

export async function getDemoDataStatus(
  _req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const countsRes = await query<{
      invoices: string;
      products: string;
      purchases: string;
      expenses: string;
    }>(
      `SELECT
         (SELECT COUNT(*) FROM invoices WHERE is_demo = TRUE)::text AS invoices,
         (SELECT COUNT(*) FROM products WHERE is_demo = TRUE)::text AS products,
         (SELECT COUNT(*) FROM purchases WHERE is_demo = TRUE)::text AS purchases,
         (SELECT COUNT(*) FROM expenses WHERE is_demo = TRUE)::text AS expenses`
    );
    const row = countsRes.rows[0];
    const counts = {
      invoices: Number(row?.invoices ?? 0),
      products: Number(row?.products ?? 0),
      purchases: Number(row?.purchases ?? 0),
      expenses: Number(row?.expenses ?? 0),
    };
    const hasDemoData =
      counts.invoices > 0 ||
      counts.products > 0 ||
      counts.purchases > 0 ||
      counts.expenses > 0;

    res.json({ hasDemoData, counts });
  } catch (err) {
    next(err);
  }
}

export async function loadThreeMonthDemoData(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const existingDemo = await client.query<{ cnt: string }>(
      `SELECT (
         (SELECT COUNT(*) FROM invoices WHERE is_demo = TRUE) +
         (SELECT COUNT(*) FROM products WHERE is_demo = TRUE) +
         (SELECT COUNT(*) FROM purchases WHERE is_demo = TRUE) +
         (SELECT COUNT(*) FROM expenses WHERE is_demo = TRUE)
       )::text AS cnt`
    );
    if (Number(existingDemo.rows[0]?.cnt ?? 0) > 0) {
      throw new AppError(
        409,
        '3-month sample data is already loaded. Delete the sample data first before loading it again.'
      );
    }

    // Lookup existing dropdown IDs (or insert if missing)
    const getOrCreateId = async (table: string, name: string): Promise<number> => {
      const found = await client.query<{ id: number }>(
        `SELECT id FROM ${table} WHERE LOWER(name) = LOWER($1) LIMIT 1`,
        [name]
      );
      if (found.rows[0]) return found.rows[0].id;
      const inserted = await client.query<{ id: number }>(
        `INSERT INTO ${table} (name) VALUES ($1) RETURNING id`,
        [name]
      );
      return inserted.rows[0].id;
    };

    const getOrCreateJob = async (
      name: string,
      serviceCategory: 'tyre_sale' | 'tyre_repair' | 'tyre_resole' | 'other_service',
      defaultPrice: number
    ): Promise<number> => {
      const found = await client.query<{ id: number }>(
        `SELECT id FROM job_service_types WHERE LOWER(name) = LOWER($1) LIMIT 1`,
        [name]
      );
      if (found.rows[0]) return found.rows[0].id;
      const inserted = await client.query<{ id: number }>(
        `INSERT INTO job_service_types (name, service_category, default_price) VALUES ($1, $2, $3) RETURNING id`,
        [name, serviceCategory, defaultPrice]
      );
      return inserted.rows[0].id;
    };

    const catBike = await getOrCreateId('tyre_categories', 'Bike');
    const catCar = await getOrCreateId('tyre_categories', 'Car');
    const catTruck = await getOrCreateId('tyre_categories', 'Truck / Bus');
    const catAuto = await getOrCreateId('tyre_categories', 'Three-Wheeler / Auto');

    const brandMrf = await getOrCreateId('tyre_brands', 'MRF');
    const brandCeat = await getOrCreateId('tyre_brands', 'CEAT');
    const brandApollo = await getOrCreateId('tyre_brands', 'Apollo');
    const brandMichelin = await getOrCreateId('tyre_brands', 'Michelin');
    const brandBridgestone = await getOrCreateId('tyre_brands', 'Bridgestone');

    const typeTubeless = await getOrCreateId('tyre_types', 'Tubeless');
    const typeTubeType = await getOrCreateId('tyre_types', 'Tube Type');
    const typeTube = await getOrCreateId('tyre_types', 'Tube');
    const typeRadial = await getOrCreateId('tyre_types', 'Radial');
    const typeBias = await getOrCreateId('tyre_types', 'Bias / Nylon');

    const size100 = await getOrCreateId('tyre_sizes', '100/90-17');
    const size90 = await getOrCreateId('tyre_sizes', '90/90-18');
    const size185 = await getOrCreateId('tyre_sizes', '185/65 R15');
    const size195 = await getOrCreateId('tyre_sizes', '195/55 R16');
    const sizeTruck = await getOrCreateId('tyre_sizes', '10.00-20');

    const jobReselling = await getOrCreateJob('Tyre Reselling', 'tyre_sale', 0);
    const jobResoling = await getOrCreateJob('Tyre Resoling', 'tyre_resole', 1100);
    const jobPuncture = await getOrCreateJob('Puncture Repair', 'tyre_repair', 120);
    const jobTubeReplace = await getOrCreateJob('Tube Replacement', 'tyre_repair', 350);
    const jobFitting = await getOrCreateJob('Tyre Fitting', 'other_service', 150);
    const jobBalancing = await getOrCreateJob('Wheel Balancing', 'other_service', 400);

    // 1. Insert 9 Sample Products + Manual Inventory (including 3 intentional LOW STOCK items)
    const demoProducts = [
      {
        name: 'MRF Nylogrip Zapper 100/90-17',
        itemKind: 'tyre',
        cat: catBike,
        brand: brandMrf,
        type: typeTubeless,
        size: size100,
        tyreNumber: 'MRF-ZAP-17',
        cost: 1550,
        sell: 1950,
        qty: 8,
        min: 4,
        loc: 'Rack A-1',
      },
      {
        name: 'CEAT Secura Zoom 90/90-18',
        itemKind: 'tyre',
        cat: catBike,
        brand: brandCeat,
        type: typeTubeless,
        size: size90,
        tyreNumber: 'CEAT-SZ-18',
        cost: 1400,
        sell: 1780,
        qty: 2, // LOW STOCK ALERT (2 <= 5)
        min: 5,
        loc: 'Rack A-2',
      },
      {
        name: 'Apollo Amazer 4G Life 185/65 R15',
        itemKind: 'tyre',
        cat: catCar,
        brand: brandApollo,
        type: typeRadial,
        size: size185,
        tyreNumber: 'APL-4G-15',
        cost: 4200,
        sell: 5100,
        qty: 6,
        min: 4,
        loc: 'Rack B-1',
      },
      {
        name: 'Bridgestone Turanza 195/55 R16',
        itemKind: 'tyre',
        cat: catCar,
        brand: brandBridgestone,
        type: typeRadial,
        size: size195,
        tyreNumber: 'BS-TZ-16',
        cost: 5600,
        sell: 6750,
        qty: 3, // LOW STOCK ALERT (3 <= 4)
        min: 4,
        loc: 'Rack B-2',
      },
      {
        name: 'Michelin City Extra 90/90-18',
        itemKind: 'tyre',
        cat: catBike,
        brand: brandMichelin,
        type: typeTubeless,
        size: size90,
        tyreNumber: 'MICH-CE-18',
        cost: 1850,
        sell: 2300,
        qty: 5,
        min: 3,
        loc: 'Rack A-3',
      },
      {
        name: 'MRF Super Lug 10.00-20 (Resoled)',
        itemKind: 'tyre',
        cat: catTruck,
        brand: brandMrf,
        type: typeBias,
        size: sizeTruck,
        tyreNumber: 'MRF-SL-20R',
        cost: 6800,
        sell: 8500,
        qty: 4,
        min: 2,
        loc: 'Heavy Bay 1',
      },
      {
        name: 'CEAT Auto Tube 4.00-8',
        itemKind: 'tube',
        cat: catAuto,
        brand: brandCeat,
        type: typeTube,
        size: size90,
        tyreNumber: '',
        cost: 220,
        sell: 350,
        qty: 12,
        min: 5,
        loc: 'Shelf C-1',
      },
      {
        name: 'Tubeless Puncture Strip & Glue Kit',
        itemKind: 'repair_material',
        cat: catBike,
        brand: brandApollo,
        type: typeTubeType,
        size: size90,
        tyreNumber: '',
        cost: 180,
        sell: 300,
        qty: 2, // LOW STOCK ALERT (2 <= 5)
        min: 5,
        loc: 'Tool Counter',
      },
    ];

    const productIds: number[] = [];
    for (const p of demoProducts) {
      const prodRes = await client.query<{ id: number }>(
        `INSERT INTO products (
           name, tyre_number, item_kind, category_id, brand_id, tyre_type_id, size_id,
           unit, cost_price, selling_price, is_demo
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, 'pcs', $8, $9, TRUE)
         RETURNING id`,
        [
          p.name,
          p.tyreNumber || null,
          p.itemKind,
          p.cat,
          p.brand,
          p.type,
          p.size,
          p.cost,
          p.sell,
        ]
      );
      const pid = prodRes.rows[0].id;
      productIds.push(pid);

      const invRes = await client.query<{ id: number }>(
        `INSERT INTO inventory (
           product_id, quantity_on_hand, low_stock_threshold, storage_location, notes
         ) VALUES ($1, $2, $3, $4, 'Sample 3-month inventory')
         RETURNING id`,
        [pid, p.qty, p.min, p.loc]
      );

      await client.query(
        `INSERT INTO inventory_history (
           product_id, inventory_id, action_type, quantity_change, previous_quantity, new_quantity, notes, created_by
         ) VALUES ($1, $2, 'initial_stock', $3, 0, $3, 'Sample 3-month demo stock loaded', $4)`,
        [pid, invRes.rows[0].id, p.qty, req.user?.id ?? null]
      );
    }

    // 2. Insert 8 Sample Customers
    const demoCustomers = [
      { name: 'Imran Khan', phone: '9835112201', veh: 'JH-02-AK-4512', type: 'Bike', addr: 'Sir Sayyad Colony, Ramgarh' },
      { name: 'Rajesh Mahto', phone: '9835112202', veh: 'JH-24-B-8890', type: 'Car / SUV', addr: 'Chitarpur, Ramgarh' },
      { name: 'Santosh Yadav', phone: '9835112203', veh: 'JH-02-T-3341', type: 'Truck / Bus', addr: 'Patratu Road, Ramgarh' },
      { name: 'Firoz Alam', phone: '9835112204', veh: 'JH-24-C-1902', type: 'Auto / 3-Wheeler', addr: 'Naisarai, Ramgarh' },
      { name: 'Deepak Verma', phone: '9835112205', veh: 'JH-01-DL-7720', type: 'Car / SUV', addr: 'Gola Road, Ramgarh' },
      { name: 'Anil Kumar Sahu', phone: '9835112206', veh: 'JH-02-M-5104', type: 'Bike', addr: 'Kuju, Ramgarh' },
      { name: 'Nasim Ansari', phone: '9835112207', veh: 'JH-24-A-6618', type: 'Pickup / LCV', addr: 'Marar, Ramgarh' },
      { name: 'Vikash Tiwari', phone: '9835112208', veh: 'JH-02-P-9023', type: 'Bike', addr: 'Ramgarh Cantt' },
    ];

    const customerIds: number[] = [];
    for (const c of demoCustomers) {
      const cRes = await client.query<{ id: number }>(
        `INSERT INTO customers (name, phone, vehicle_number, vehicle_type, address, is_demo)
         VALUES ($1, $2, $3, $4, $5, TRUE) RETURNING id`,
        [c.name, c.phone, c.veh, c.type, c.addr]
      );
      customerIds.push(cRes.rows[0].id);
    }

    // 3. Insert 6 Supplier Purchases across 3 months
    const demoPurchases = [
      { daysAgo: 82, supplier: 'Ranchi Tyre Depot', phone: '9431100112', invNo: 'RTD-901', prodIdx: 0, qty: 6, rate: 1550, paid: 9300 },
      { daysAgo: 68, supplier: 'Jharkhand Auto Wheels', phone: '9431100223', invNo: 'JAW-412', prodIdx: 2, qty: 4, rate: 4200, paid: 16800 },
      { daysAgo: 51, supplier: 'Hazaribagh Retread & Tubes', phone: '9431100334', invNo: 'HRT-118', prodIdx: 6, qty: 15, rate: 220, paid: 3300 },
      { daysAgo: 35, supplier: 'Ranchi Tyre Depot', phone: '9431100112', invNo: 'RTD-988', prodIdx: 3, qty: 3, rate: 5600, paid: 10000 },
      { daysAgo: 18, supplier: 'Bokaro Tyre House', phone: '9431100445', invNo: 'BTH-205', prodIdx: 1, qty: 5, rate: 1400, paid: 7000 },
      { daysAgo: 5, supplier: 'Jharkhand Auto Wheels', phone: '9431100223', invNo: 'JAW-530', prodIdx: 5, qty: 2, rate: 6800, paid: 0 },
    ];

    for (let i = 0; i < demoPurchases.length; i += 1) {
      const dp = demoPurchases[i];
      const pDate = daysAgoIso(dp.daysAgo);
      const total = dp.qty * dp.rate;
      const status = dp.paid === 0 ? 'unpaid' : dp.paid >= total ? 'paid' : 'partial';
      const pNum = `DEMO-PUR-${String(i + 1).padStart(3, '0')}`;
      const prod = demoProducts[dp.prodIdx];

      const purRes = await client.query<{ id: number }>(
        `INSERT INTO purchases (
           purchase_number, supplier_name, supplier_phone, supplier_invoice_no, purchase_date,
           subtotal, discount_amount, gst_amount, total_amount, amount_paid, payment_status,
           notes, created_by, is_demo
         ) VALUES ($1, $2, $3, $4, $5::date, $6, 0, 0, $6, $7, $8, 'Sample 3-month purchase', $9, TRUE)
         RETURNING id`,
        [pNum, dp.supplier, dp.phone, dp.invNo, pDate, total, dp.paid, status, req.user?.id ?? null]
      );
      const purId = purRes.rows[0].id;

      await client.query(
        `INSERT INTO purchase_items (
           purchase_id, product_id, product_name, item_description, brand_id, tyre_type_id, size_id,
           quantity, unit_cost, line_total
         ) VALUES ($1, $2, $3, $3, $4, $5, $6, $7, $8, $9)`,
        [purId, productIds[dp.prodIdx], prod.name, prod.brand, prod.type, prod.size, dp.qty, dp.rate, total]
      );

      if (dp.paid > 0) {
        await client.query(
          `INSERT INTO payments (
             payment_date, direction, purchase_id, amount, payment_method, notes, created_by
           ) VALUES ($1::date, 'outgoing', $2, $3, 'bank_transfer', 'Sample purchase payment', $4)`,
          [pDate, purId, dp.paid, req.user?.id ?? null]
        );
      }
    }

    // 4. Insert 12 Shop Expenses across 3 months
    const demoExpenses = [
      { daysAgo: 85, cat: 'Shop Rent', title: 'Shop Rent (Month -2)', amt: 4500, method: 'cash', to: 'Landlord' },
      { daysAgo: 78, cat: 'Electricity & Water', title: 'Electricity Bill (Month -2)', amt: 1150, method: 'upi', to: 'JBVNL' },
      { daysAgo: 70, cat: 'Resole Material & Rubber', title: 'Tread Rubber & Vulcanizing Gum', amt: 2800, method: 'cash', to: 'Ramgarh Rubber Co.' },
      { daysAgo: 62, cat: 'Helper / Tea & Refreshments', title: 'Shop Tea & Helper Allowance', amt: 900, method: 'cash', to: 'Staff' },
      { daysAgo: 54, cat: 'Shop Rent', title: 'Shop Rent (Last Month)', amt: 4500, method: 'cash', to: 'Landlord' },
      { daysAgo: 47, cat: 'Electricity & Water', title: 'Electricity Bill (Last Month)', amt: 1280, method: 'upi', to: 'JBVNL' },
      { daysAgo: 38, cat: 'Tools & Machinery', title: 'Air Compressor Belt & Gauge', amt: 750, method: 'cash', to: 'Ramgarh Hardware' },
      { daysAgo: 29, cat: 'Resole Material & Rubber', title: 'Cushion Gum & Bonding Solution', amt: 2400, method: 'upi', to: 'Ramgarh Rubber Co.' },
      { daysAgo: 22, cat: 'Shop Rent', title: 'Shop Rent (This Month)', amt: 4500, method: 'cash', to: 'Landlord' },
      { daysAgo: 15, cat: 'Electricity & Water', title: 'Electricity Bill (This Month)', amt: 1320, method: 'upi', to: 'JBVNL' },
      { daysAgo: 7, cat: 'Repair Consumables & Patches', title: 'Tube Patches & Valve Pins', amt: 620, method: 'cash', to: 'Local Market' },
      { daysAgo: 1, cat: 'Helper / Tea & Refreshments', title: 'Shop Refreshments & Cleaning', amt: 350, method: 'cash', to: 'Daily Expense' },
    ];

    for (const ex of demoExpenses) {
      await client.query(
        `INSERT INTO expenses (
           expense_date, category, title, amount, payment_method, paid_to, notes, created_by, is_demo
         ) VALUES ($1::date, $2, $3, $4, $5, $6, 'Sample 3-month expense', $7, TRUE)`,
        [daysAgoIso(ex.daysAgo), ex.cat, ex.title, ex.amt, ex.method, ex.to, req.user?.id ?? null]
      );
    }

    // 5. Insert 24 Realistic Invoices across 90 days (covering 2 Months Ago, Last Month, This Month, Last 7 Days, Yesterday & Today!)
    const settingsLock = await client.query<{
      id: number;
      invoice_prefix: string;
      next_invoice_number: number;
    }>('SELECT id, invoice_prefix, next_invoice_number FROM shop_settings LIMIT 1 FOR UPDATE');

    const cfg = settingsLock.rows[0];
    let seq = cfg?.next_invoice_number ?? 1;
    const prefix = cfg?.invoice_prefix ?? 'ST';

    const demoInvoices: Array<{
      daysAgo: number;
      custIdx: number;
      discount: number;
      paidRatio: number; // 1 = paid, 0.5 = partial, 0 = unpaid
      method: 'cash' | 'upi' | 'card';
      lines: Array<{
        itemType: 'product' | 'service';
        prodIdx: number | null;
        jobId: number | null;
        cat: 'tyre_sale' | 'tyre_repair' | 'tyre_resole' | 'other_service';
        desc: string;
        qty: number;
        price: number;
        catId: number;
        brandId: number;
        typeId: number;
        sizeId: number;
      }>;
    }> = [
      // ~2 Months Ago
      { daysAgo: 84, custIdx: 0, discount: 50, paidRatio: 1, method: 'cash', lines: [
        { itemType: 'product', prodIdx: 0, jobId: jobReselling, cat: 'tyre_sale', desc: 'MRF Nylogrip Zapper 100/90-17', qty: 1, price: 1950, catId: catBike, brandId: brandMrf, typeId: typeTubeless, sizeId: size100 },
        { itemType: 'service', prodIdx: null, jobId: jobFitting, cat: 'other_service', desc: 'Tyre Fitting', qty: 1, price: 100, catId: catBike, brandId: brandMrf, typeId: typeTubeless, sizeId: size100 },
      ]},
      { daysAgo: 79, custIdx: 2, discount: 0, paidRatio: 1, method: 'upi', lines: [
        { itemType: 'service', prodIdx: null, jobId: jobResoling, cat: 'tyre_resole', desc: 'Tyre Resoling (Truck Rear)', qty: 2, price: 2400, catId: catTruck, brandId: brandMrf, typeId: typeBias, sizeId: sizeTruck },
      ]},
      { daysAgo: 75, custIdx: 1, discount: 100, paidRatio: 1, method: 'card', lines: [
        { itemType: 'product', prodIdx: 2, jobId: jobReselling, cat: 'tyre_sale', desc: 'Apollo Amazer 4G Life 185/65 R15', qty: 2, price: 5100, catId: catCar, brandId: brandApollo, typeId: typeRadial, sizeId: size185 },
        { itemType: 'service', prodIdx: null, jobId: jobBalancing, cat: 'other_service', desc: 'Wheel Balancing', qty: 2, price: 350, catId: catCar, brandId: brandApollo, typeId: typeRadial, sizeId: size185 },
      ]},
      { daysAgo: 71, custIdx: 3, discount: 0, paidRatio: 1, method: 'cash', lines: [
        { itemType: 'service', prodIdx: null, jobId: jobPuncture, cat: 'tyre_repair', desc: 'Puncture Repair (Auto Tube)', qty: 2, price: 100, catId: catAuto, brandId: brandCeat, typeId: typeTubeType, sizeId: size90 },
        { itemType: 'product', prodIdx: 6, jobId: jobTubeReplace, cat: 'tyre_sale', desc: 'CEAT Auto Tube 4.00-8', qty: 1, price: 350, catId: catAuto, brandId: brandCeat, typeId: typeTube, sizeId: size90 },
      ]},
      { daysAgo: 64, custIdx: 5, discount: 0, paidRatio: 1, method: 'upi', lines: [
        { itemType: 'service', prodIdx: null, jobId: jobPuncture, cat: 'tyre_repair', desc: 'Puncture Repair (Tubeless)', qty: 1, price: 120, catId: catBike, brandId: brandCeat, typeId: typeTubeless, sizeId: size90 },
      ]},
      // ~1 Month Ago (Last Month)
      { daysAgo: 56, custIdx: 4, discount: 200, paidRatio: 1, method: 'upi', lines: [
        { itemType: 'product', prodIdx: 3, jobId: jobReselling, cat: 'tyre_sale', desc: 'Bridgestone Turanza 195/55 R16', qty: 2, price: 6750, catId: catCar, brandId: brandBridgestone, typeId: typeRadial, sizeId: size195 },
      ]},
      { daysAgo: 50, custIdx: 6, discount: 0, paidRatio: 1, method: 'cash', lines: [
        { itemType: 'service', prodIdx: null, jobId: jobResoling, cat: 'tyre_resole', desc: 'Tyre Resoling (Pickup Tyre)', qty: 2, price: 1450, catId: catTruck, brandId: brandApollo, typeId: typeBias, sizeId: sizeTruck },
      ]},
      { daysAgo: 44, custIdx: 7, discount: 0, paidRatio: 1, method: 'cash', lines: [
        { itemType: 'product', prodIdx: 1, jobId: jobReselling, cat: 'tyre_sale', desc: 'CEAT Secura Zoom 90/90-18', qty: 1, price: 1780, catId: catBike, brandId: brandCeat, typeId: typeTubeless, sizeId: size90 },
      ]},
      { daysAgo: 40, custIdx: 2, discount: 300, paidRatio: 0.6, method: 'upi', lines: [
        { itemType: 'product', prodIdx: 5, jobId: jobReselling, cat: 'tyre_sale', desc: 'MRF Super Lug 10.00-20 (Resoled)', qty: 1, price: 8500, catId: catTruck, brandId: brandMrf, typeId: typeBias, sizeId: sizeTruck },
      ]},
      { daysAgo: 36, custIdx: 1, discount: 0, paidRatio: 1, method: 'cash', lines: [
        { itemType: 'service', prodIdx: null, jobId: jobPuncture, cat: 'tyre_repair', desc: 'Puncture Repair & Valve Check', qty: 1, price: 180, catId: catCar, brandId: brandApollo, typeId: typeTubeless, sizeId: size185 },
        { itemType: 'service', prodIdx: null, jobId: jobBalancing, cat: 'other_service', desc: 'Wheel Balancing', qty: 4, price: 300, catId: catCar, brandId: brandApollo, typeId: typeTubeless, sizeId: size185 },
      ]},
      { daysAgo: 31, custIdx: 3, discount: 0, paidRatio: 1, method: 'cash', lines: [
        { itemType: 'service', prodIdx: null, jobId: jobResoling, cat: 'tyre_resole', desc: 'Tyre Resoling (3-Wheeler)', qty: 3, price: 950, catId: catAuto, brandId: brandCeat, typeId: typeTubeType, sizeId: size90 },
      ]},
      // This Month
      { daysAgo: 25, custIdx: 0, discount: 50, paidRatio: 1, method: 'upi', lines: [
        { itemType: 'product', prodIdx: 4, jobId: jobReselling, cat: 'tyre_sale', desc: 'Michelin City Extra 90/90-18', qty: 1, price: 2300, catId: catBike, brandId: brandMichelin, typeId: typeTubeless, sizeId: size90 },
        { itemType: 'service', prodIdx: null, jobId: jobFitting, cat: 'other_service', desc: 'Tyre Fitting', qty: 1, price: 100, catId: catBike, brandId: brandMichelin, typeId: typeTubeless, sizeId: size90 },
      ]},
      { daysAgo: 21, custIdx: 5, discount: 0, paidRatio: 1, method: 'cash', lines: [
        { itemType: 'service', prodIdx: null, jobId: jobPuncture, cat: 'tyre_repair', desc: 'Puncture Repair (Bike)', qty: 2, price: 100, catId: catBike, brandId: brandMrf, typeId: typeTubeless, sizeId: size100 },
      ]},
      { daysAgo: 17, custIdx: 4, discount: 150, paidRatio: 1, method: 'card', lines: [
        { itemType: 'product', prodIdx: 2, jobId: jobReselling, cat: 'tyre_sale', desc: 'Apollo Amazer 4G Life 185/65 R15', qty: 2, price: 5100, catId: catCar, brandId: brandApollo, typeId: typeRadial, sizeId: size185 },
      ]},
      { daysAgo: 13, custIdx: 6, discount: 0, paidRatio: 0.5, method: 'upi', lines: [
        { itemType: 'service', prodIdx: null, jobId: jobResoling, cat: 'tyre_resole', desc: 'Tyre Resoling (LCV Pair)', qty: 2, price: 1650, catId: catTruck, brandId: brandMrf, typeId: typeBias, sizeId: sizeTruck },
      ]},
      { daysAgo: 9, custIdx: 7, discount: 0, paidRatio: 1, method: 'cash', lines: [
        { itemType: 'service', prodIdx: null, jobId: jobTubeReplace, cat: 'tyre_repair', desc: 'Tube Replacement', qty: 1, price: 380, catId: catBike, brandId: brandCeat, typeId: typeTube, sizeId: size90 },
        { itemType: 'service', prodIdx: null, jobId: jobPuncture, cat: 'tyre_repair', desc: 'Puncture Repair', qty: 1, price: 100, catId: catBike, brandId: brandCeat, typeId: typeTube, sizeId: size90 },
      ]},
      // Last 7 Days
      { daysAgo: 5, custIdx: 1, discount: 100, paidRatio: 1, method: 'upi', lines: [
        { itemType: 'product', prodIdx: 3, jobId: jobReselling, cat: 'tyre_sale', desc: 'Bridgestone Turanza 195/55 R16', qty: 1, price: 6750, catId: catCar, brandId: brandBridgestone, typeId: typeRadial, sizeId: size195 },
        { itemType: 'service', prodIdx: null, jobId: jobBalancing, cat: 'other_service', desc: 'Wheel Balancing', qty: 1, price: 350, catId: catCar, brandId: brandBridgestone, typeId: typeRadial, sizeId: size195 },
      ]},
      { daysAgo: 3, custIdx: 2, discount: 0, paidRatio: 0, method: 'cash', lines: [
        { itemType: 'service', prodIdx: null, jobId: jobResoling, cat: 'tyre_resole', desc: 'Tyre Resoling (Heavy Truck)', qty: 1, price: 2600, catId: catTruck, brandId: brandMrf, typeId: typeBias, sizeId: sizeTruck },
      ]},
      { daysAgo: 2, custIdx: 3, discount: 0, paidRatio: 1, method: 'cash', lines: [
        { itemType: 'product', prodIdx: 6, jobId: jobTubeReplace, cat: 'tyre_sale', desc: 'CEAT Auto Tube 4.00-8', qty: 2, price: 350, catId: catAuto, brandId: brandCeat, typeId: typeTube, sizeId: size90 },
        { itemType: 'service', prodIdx: null, jobId: jobPuncture, cat: 'tyre_repair', desc: 'Puncture Repair', qty: 1, price: 120, catId: catAuto, brandId: brandCeat, typeId: typeTube, sizeId: size90 },
      ]},
      { daysAgo: 1, custIdx: 0, discount: 50, paidRatio: 1, method: 'upi', lines: [
        { itemType: 'product', prodIdx: 0, jobId: jobReselling, cat: 'tyre_sale', desc: 'MRF Nylogrip Zapper 100/90-17', qty: 1, price: 1950, catId: catBike, brandId: brandMrf, typeId: typeTubeless, sizeId: size100 },
      ]},
      // Today
      { daysAgo: 0, custIdx: 5, discount: 0, paidRatio: 1, method: 'upi', lines: [
        { itemType: 'service', prodIdx: null, jobId: jobPuncture, cat: 'tyre_repair', desc: 'Puncture Repair (Tubeless)', qty: 2, price: 120, catId: catBike, brandId: brandCeat, typeId: typeTubeless, sizeId: size90 },
        { itemType: 'service', prodIdx: null, jobId: jobFitting, cat: 'other_service', desc: 'Tyre Fitting & Air Check', qty: 1, price: 100, catId: catBike, brandId: brandCeat, typeId: typeTubeless, sizeId: size90 },
      ]},
      { daysAgo: 0, custIdx: 4, discount: 100, paidRatio: 0.5, method: 'cash', lines: [
        { itemType: 'service', prodIdx: null, jobId: jobResoling, cat: 'tyre_resole', desc: 'Tyre Resoling', qty: 1, price: 1500, catId: catCar, brandId: brandApollo, typeId: typeRadial, sizeId: size185 },
        { itemType: 'service', prodIdx: null, jobId: jobBalancing, cat: 'other_service', desc: 'Wheel Balancing', qty: 2, price: 350, catId: catCar, brandId: brandApollo, typeId: typeRadial, sizeId: size185 },
      ]},
    ];

    for (const di of demoInvoices) {
      const cust = demoCustomers[di.custIdx];
      const custId = customerIds[di.custIdx];
      const invDate = daysAgoIso(di.daysAgo);

      let invNum = `${prefix}-${String(seq).padStart(4, '0')}`;
      while (
        (await client.query('SELECT 1 FROM invoices WHERE invoice_number = $1 LIMIT 1', [invNum]))
          .rowCount !== 0
      ) {
        seq += 1;
        invNum = `${prefix}-${String(seq).padStart(4, '0')}`;
      }
      seq += 1;

      const subtotal = di.lines.reduce((s, l) => s + l.qty * l.price, 0);
      const total = Math.max(0, subtotal - di.discount);
      const paid = Math.round(total * di.paidRatio);
      const status = paid === 0 ? 'unpaid' : paid >= total ? 'paid' : 'partial';
      const shareToken = crypto.randomBytes(24).toString('hex');

      const invRes = await client.query<{ id: number }>(
        `INSERT INTO invoices (
           invoice_number, customer_id, customer_name, customer_phone, customer_address,
           vehicle_number, vehicle_type, invoice_date, is_gst_invoice, gst_rate_applied,
           subtotal, discount_amount, gst_amount, total_amount, amount_paid, payment_status,
           notes, share_token, created_by, is_demo
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8::date, FALSE, 0, $9, $10, 0, $11, $12, $13, 'Sample 3-month demo bill', $14, $15, TRUE)
         RETURNING id`,
        [
          invNum,
          custId,
          cust.name,
          cust.phone,
          cust.addr,
          cust.veh,
          cust.type,
          invDate,
          subtotal,
          di.discount,
          total,
          paid,
          status,
          shareToken,
          req.user?.id ?? null,
        ]
      );
      const invId = invRes.rows[0].id;

      for (const l of di.lines) {
        const prodId = l.prodIdx !== null ? productIds[l.prodIdx] : null;
        const unitCost = l.prodIdx !== null ? demoProducts[l.prodIdx].cost : null;
        await client.query(
          `INSERT INTO invoice_items (
             invoice_id, item_type, product_id, job_service_type_id, service_category,
             description, category_id, brand_id, tyre_type_id, size_id,
             vehicle_details, quantity, unit_price, unit_cost_at_sale, gst_rate, gst_amount, line_total
           ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, 0, 0, $15)`,
          [
            invId,
            l.itemType,
            prodId,
            l.jobId,
            l.cat,
            l.desc,
            l.catId,
            l.brandId,
            l.typeId,
            l.sizeId,
            cust.veh,
            l.qty,
            l.price,
            unitCost,
            l.qty * l.price,
          ]
        );
      }

      if (paid > 0) {
        await client.query(
          `INSERT INTO payments (
             payment_date, direction, invoice_id, amount, payment_method, notes, created_by
           ) VALUES ($1::date, 'incoming', $2, $3, $4, 'Sample invoice payment', $5)`,
          [invDate, invId, paid, di.method, req.user?.id ?? null]
        );
      }

      await client.query(
        `INSERT INTO invoice_audit_logs (invoice_id, action, summary, edited_by)
         VALUES ($1, 'created', $2, $3)`,
        [invId, `Sample invoice ${invNum} created`, req.user?.id ?? null]
      );
    }

    if (cfg) {
      await client.query(
        'UPDATE shop_settings SET next_invoice_number = $1, updated_at = NOW() WHERE id = $2',
        [seq, cfg.id]
      );
    }

    await client.query(
      `INSERT INTO audit_logs (entity_type, action, summary, performed_by)
       VALUES ('demo_data', 'loaded', 'Loaded 3 months of sample data (products, purchases, expenses, invoices)', $1)`,
      [req.user?.id ?? null]
    );

    await client.query('COMMIT');
    res.status(201).json({
      message:
        '3 months of sample shop data loaded! Explore Dashboard, Billing, Inventory, Purchases, Expenses, Sales History & Reports. You can delete all sample data anytime from Settings.',
    });
  } catch (err) {
    await client.query('ROLLBACK');
    next(err);
  } finally {
    client.release();
  }
}

export async function clearDemoData(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const delInv = await client.query('DELETE FROM invoices WHERE is_demo = TRUE RETURNING id');
    const delPur = await client.query('DELETE FROM purchases WHERE is_demo = TRUE RETURNING id');
    const delExp = await client.query('DELETE FROM expenses WHERE is_demo = TRUE RETURNING id');
    const delProd = await client.query('DELETE FROM products WHERE is_demo = TRUE RETURNING id');
    const delCust = await client.query('DELETE FROM customers WHERE is_demo = TRUE RETURNING id');

    // Reset next_invoice_number safely based on remaining real invoices
    const maxRealRes = await client.query<{ cnt: string }>(
      'SELECT COUNT(*)::text AS cnt FROM invoices'
    );
    if (Number(maxRealRes.rows[0]?.cnt ?? 0) === 0) {
      await client.query('UPDATE shop_settings SET next_invoice_number = 1, updated_at = NOW()');
    }

    await client.query(
      `INSERT INTO audit_logs (entity_type, action, summary, details, performed_by)
       VALUES ('demo_data', 'cleared', 'Removed all 3-month sample data records', $1::jsonb, $2)`,
      [
        JSON.stringify({
          invoicesRemoved: delInv.rowCount ?? 0,
          purchasesRemoved: delPur.rowCount ?? 0,
          expensesRemoved: delExp.rowCount ?? 0,
          productsRemoved: delProd.rowCount ?? 0,
          customersRemoved: delCust.rowCount ?? 0,
        }),
        req.user?.id ?? null,
      ]
    );

    await client.query('COMMIT');
    res.json({
      message:
        'All sample data has been deleted! Your real shop records, settings, and custom dropdowns remain intact.',
      removed: {
        invoices: delInv.rowCount ?? 0,
        purchases: delPur.rowCount ?? 0,
        expenses: delExp.rowCount ?? 0,
        products: delProd.rowCount ?? 0,
        customers: delCust.rowCount ?? 0,
      },
    });
  } catch (err) {
    await client.query('ROLLBACK');
    next(err);
  } finally {
    client.release();
  }
}
