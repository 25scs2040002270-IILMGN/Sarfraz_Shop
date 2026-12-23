import { randomHex } from './crypto';
import { type LocalDatabaseSnapshot, getLocalDb, mutateLocalDb, nextId } from './db';

function daysAgoIso(daysAgo: number): string {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

export async function getLocalDemoDataStatus(): Promise<{
  hasDemoData: boolean;
  counts: { invoices: number; products: number; purchases: number; expenses: number };
}> {
  const db = await getLocalDb();
  const counts = {
    invoices: db.invoices.filter((i) => i.isDemo).length,
    products: db.products.filter((p) => p.isDemo).length,
    purchases: db.purchases.filter((p) => p.isDemo).length,
    expenses: db.expenses.filter((e) => e.isDemo).length,
  };
  return {
    hasDemoData:
      counts.invoices > 0 ||
      counts.products > 0 ||
      counts.purchases > 0 ||
      counts.expenses > 0,
    counts,
  };
}

function getOrCreateSimpleId(
  db: LocalDatabaseSnapshot,
  collection: 'categories' | 'brands' | 'types' | 'sizes',
  name: string,
  now: string
): number {
  const list = db[collection];
  const found = list.find((item) => item.name.toLowerCase() === name.toLowerCase());
  if (found) return found.id;
  const id = nextId(db, collection);
  list.push({ id, name, description: '', isActive: true, createdAt: now, updatedAt: now });
  return id;
}

function getOrCreateJobId(
  db: LocalDatabaseSnapshot,
  name: string,
  serviceCategory: 'tyre_sale' | 'tyre_repair' | 'tyre_resole' | 'other_service',
  defaultPrice: number,
  now: string
): number {
  const found = db.jobTypes.find((j) => j.name.toLowerCase() === name.toLowerCase());
  if (found) return found.id;
  const id = nextId(db, 'jobTypes');
  db.jobTypes.push({
    id,
    name,
    serviceCategory,
    defaultPrice,
    description: '',
    isActive: true,
    createdAt: now,
    updatedAt: now,
  });
  return id;
}

export async function loadLocalThreeMonthDemoData(userId: number | null): Promise<{ message: string }> {
  return mutateLocalDb((db) => {
    const hasAnyDemo =
      db.invoices.some((i) => i.isDemo) ||
      db.products.some((p) => p.isDemo) ||
      db.purchases.some((p) => p.isDemo) ||
      db.expenses.some((e) => e.isDemo);

    if (hasAnyDemo) {
      throw new Error(
        '3-month sample data is already loaded. Delete the sample data first before loading it again.'
      );
    }

    const now = new Date().toISOString();

    const catBike = getOrCreateSimpleId(db, 'categories', 'Bike', now);
    const catCar = getOrCreateSimpleId(db, 'categories', 'Car', now);
    const catTruck = getOrCreateSimpleId(db, 'categories', 'Truck / Bus', now);
    const catAuto = getOrCreateSimpleId(db, 'categories', 'Three-Wheeler / Auto', now);

    const brandMrf = getOrCreateSimpleId(db, 'brands', 'MRF', now);
    const brandCeat = getOrCreateSimpleId(db, 'brands', 'CEAT', now);
    const brandApollo = getOrCreateSimpleId(db, 'brands', 'Apollo', now);
    const brandMichelin = getOrCreateSimpleId(db, 'brands', 'Michelin', now);
    const brandBridgestone = getOrCreateSimpleId(db, 'brands', 'Bridgestone', now);

    const typeTubeless = getOrCreateSimpleId(db, 'types', 'Tubeless', now);
    const typeTubeType = getOrCreateSimpleId(db, 'types', 'Tube Type', now);
    const typeTube = getOrCreateSimpleId(db, 'types', 'Tube', now);
    const typeRadial = getOrCreateSimpleId(db, 'types', 'Radial', now);
    const typeBias = getOrCreateSimpleId(db, 'types', 'Bias / Nylon', now);

    const size100 = getOrCreateSimpleId(db, 'sizes', '100/90-17', now);
    const size90 = getOrCreateSimpleId(db, 'sizes', '90/90-18', now);
    const size185 = getOrCreateSimpleId(db, 'sizes', '185/65 R15', now);
    const size195 = getOrCreateSimpleId(db, 'sizes', '195/55 R16', now);
    const sizeTruck = getOrCreateSimpleId(db, 'sizes', '10.00-20', now);

    const jobReselling = getOrCreateJobId(db, 'Tyre Reselling', 'tyre_sale', 0, now);
    const jobResoling = getOrCreateJobId(db, 'Tyre Resoling', 'tyre_resole', 1100, now);
    const jobPuncture = getOrCreateJobId(db, 'Puncture Repair', 'tyre_repair', 120, now);
    const jobTubeReplace = getOrCreateJobId(db, 'Tube Replacement', 'tyre_repair', 350, now);
    const jobFitting = getOrCreateJobId(db, 'Tyre Fitting', 'other_service', 150, now);
    const jobBalancing = getOrCreateJobId(db, 'Wheel Balancing', 'other_service', 400, now);

    const demoProducts = [
      {
        name: 'MRF Nylogrip Zapper 100/90-17',
        itemKind: 'tyre' as const,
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
        itemKind: 'tyre' as const,
        cat: catBike,
        brand: brandCeat,
        type: typeTubeless,
        size: size90,
        tyreNumber: 'CEAT-SZ-18',
        cost: 1400,
        sell: 1780,
        qty: 2,
        min: 5,
        loc: 'Rack A-2',
      },
      {
        name: 'Apollo Amazer 4G Life 185/65 R15',
        itemKind: 'tyre' as const,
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
        itemKind: 'tyre' as const,
        cat: catCar,
        brand: brandBridgestone,
        type: typeRadial,
        size: size195,
        tyreNumber: 'BS-TZ-16',
        cost: 5600,
        sell: 6750,
        qty: 3,
        min: 4,
        loc: 'Rack B-2',
      },
      {
        name: 'Michelin City Extra 90/90-18',
        itemKind: 'tyre' as const,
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
        itemKind: 'tyre' as const,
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
        itemKind: 'tube' as const,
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
        itemKind: 'repair_material' as const,
        cat: catBike,
        brand: brandApollo,
        type: typeTubeType,
        size: size90,
        tyreNumber: '',
        cost: 180,
        sell: 300,
        qty: 2,
        min: 5,
        loc: 'Tool Counter',
      },
    ];

    const productIds: number[] = [];
    for (const p of demoProducts) {
      const pid = nextId(db, 'products');
      productIds.push(pid);
      db.products.push({
        id: pid,
        sku: '',
        name: p.name,
        tyreNumber: p.tyreNumber,
        itemKind: p.itemKind,
        categoryId: p.cat,
        brandId: p.brand,
        tyreTypeId: p.type,
        sizeId: p.size,
        unit: 'pcs',
        costPrice: p.cost,
        sellingPrice: p.sell,
        description: '',
        isDemo: true,
        createdAt: now,
        updatedAt: now,
      });

      const invId = nextId(db, 'inventory');
      db.inventory.push({
        id: invId,
        productId: pid,
        quantityOnHand: p.qty,
        lowStockThreshold: p.min,
        storageLocation: p.loc,
        notes: 'Sample 3-month inventory',
        lastManualUpdateAt: now,
        updatedAt: now,
      });

      db.inventoryHistory.push({
        id: nextId(db, 'inventoryHistory'),
        productId: pid,
        inventoryId: invId,
        actionType: 'initial_stock',
        quantityChange: p.qty,
        previousQuantity: 0,
        newQuantity: p.qty,
        notes: 'Sample 3-month demo stock loaded',
        createdBy: userId,
        createdAt: now,
      });
    }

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
      const cid = nextId(db, 'customers');
      customerIds.push(cid);
      db.customers.push({
        id: cid,
        name: c.name,
        phone: c.phone,
        vehicleNumber: c.veh,
        vehicleType: c.type,
        address: c.addr,
        isDemo: true,
        createdAt: now,
        updatedAt: now,
      });
    }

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

      const purId = nextId(db, 'purchases');
      db.purchases.push({
        id: purId,
        purchaseNumber: pNum,
        supplierName: dp.supplier,
        supplierPhone: dp.phone,
        supplierInvoiceNo: dp.invNo,
        purchaseDate: pDate,
        subtotal: total,
        discountAmount: 0,
        totalAmount: total,
        amountPaid: dp.paid,
        paymentStatus: status,
        notes: 'Sample 3-month purchase',
        isDemo: true,
        createdBy: userId,
        createdAt: `${pDate}T10:00:00.000Z`,
        updatedAt: now,
      });

      db.purchaseItems.push({
        id: nextId(db, 'purchaseItems'),
        purchaseId: purId,
        productId: productIds[dp.prodIdx],
        productName: prod.name,
        itemDescription: prod.name,
        brandId: prod.brand,
        tyreTypeId: prod.type,
        sizeId: prod.size,
        quantity: dp.qty,
        unitCost: dp.rate,
        lineTotal: total,
      });

      if (dp.paid > 0) {
        db.payments.push({
          id: nextId(db, 'payments'),
          paymentDate: pDate,
          direction: 'outgoing',
          invoiceId: null,
          purchaseId: purId,
          amount: dp.paid,
          paymentMethod: 'bank_transfer',
          referenceNo: '',
          notes: 'Sample purchase payment',
          createdBy: userId,
          createdAt: `${pDate}T10:00:00.000Z`,
        });
      }
    }

    const demoExpenses = [
      { daysAgo: 85, cat: 'Shop Rent', title: 'Shop Rent (Month -2)', amt: 4500, method: 'cash' as const, to: 'Landlord' },
      { daysAgo: 78, cat: 'Electricity & Water', title: 'Electricity Bill (Month -2)', amt: 1150, method: 'upi' as const, to: 'JBVNL' },
      { daysAgo: 70, cat: 'Resole Material & Rubber', title: 'Tread Rubber & Vulcanizing Gum', amt: 2800, method: 'cash' as const, to: 'Ramgarh Rubber Co.' },
      { daysAgo: 62, cat: 'Helper / Tea & Refreshments', title: 'Shop Tea & Helper Allowance', amt: 900, method: 'cash' as const, to: 'Staff' },
      { daysAgo: 54, cat: 'Shop Rent', title: 'Shop Rent (Last Month)', amt: 4500, method: 'cash' as const, to: 'Landlord' },
      { daysAgo: 47, cat: 'Electricity & Water', title: 'Electricity Bill (Last Month)', amt: 1280, method: 'upi' as const, to: 'JBVNL' },
      { daysAgo: 38, cat: 'Tools & Machinery', title: 'Air Compressor Belt & Gauge', amt: 750, method: 'cash' as const, to: 'Ramgarh Hardware' },
      { daysAgo: 29, cat: 'Resole Material & Rubber', title: 'Cushion Gum & Bonding Solution', amt: 2400, method: 'upi' as const, to: 'Ramgarh Rubber Co.' },
      { daysAgo: 22, cat: 'Shop Rent', title: 'Shop Rent (This Month)', amt: 4500, method: 'cash' as const, to: 'Landlord' },
      { daysAgo: 15, cat: 'Electricity & Water', title: 'Electricity Bill (This Month)', amt: 1320, method: 'upi' as const, to: 'JBVNL' },
      { daysAgo: 7, cat: 'Repair Consumables & Patches', title: 'Tube Patches & Valve Pins', amt: 620, method: 'cash' as const, to: 'Local Market' },
      { daysAgo: 1, cat: 'Helper / Tea & Refreshments', title: 'Shop Refreshments & Cleaning', amt: 350, method: 'cash' as const, to: 'Daily Expense' },
    ];

    for (const ex of demoExpenses) {
      const ed = daysAgoIso(ex.daysAgo);
      db.expenses.push({
        id: nextId(db, 'expenses'),
        expenseDate: ed,
        category: ex.cat,
        title: ex.title,
        amount: ex.amt,
        paymentMethod: ex.method,
        paidTo: ex.to,
        referenceNo: '',
        notes: 'Sample 3-month expense',
        isDemo: true,
        createdBy: userId,
        createdAt: `${ed}T11:00:00.000Z`,
        updatedAt: now,
      });
    }

    const demoInvoices = [
      { daysAgo: 84, custIdx: 0, discount: 50, paidRatio: 1, method: 'cash', lines: [
        { itemType: 'product' as const, prodIdx: 0, jobId: jobReselling, cat: 'tyre_sale' as const, desc: 'MRF Nylogrip Zapper 100/90-17', qty: 1, price: 1950, catId: catBike, brandId: brandMrf, typeId: typeTubeless, sizeId: size100 },
        { itemType: 'service' as const, prodIdx: null, jobId: jobFitting, cat: 'other_service' as const, desc: 'Tyre Fitting', qty: 1, price: 100, catId: catBike, brandId: brandMrf, typeId: typeTubeless, sizeId: size100 },
      ]},
      { daysAgo: 79, custIdx: 2, discount: 0, paidRatio: 1, method: 'upi', lines: [
        { itemType: 'service' as const, prodIdx: null, jobId: jobResoling, cat: 'tyre_resole' as const, desc: 'Tyre Resoling (Truck Rear)', qty: 2, price: 2400, catId: catTruck, brandId: brandMrf, typeId: typeBias, sizeId: sizeTruck },
      ]},
      { daysAgo: 75, custIdx: 1, discount: 100, paidRatio: 1, method: 'card', lines: [
        { itemType: 'product' as const, prodIdx: 2, jobId: jobReselling, cat: 'tyre_sale' as const, desc: 'Apollo Amazer 4G Life 185/65 R15', qty: 2, price: 5100, catId: catCar, brandId: brandApollo, typeId: typeRadial, sizeId: size185 },
        { itemType: 'service' as const, prodIdx: null, jobId: jobBalancing, cat: 'other_service' as const, desc: 'Wheel Balancing', qty: 2, price: 350, catId: catCar, brandId: brandApollo, typeId: typeRadial, sizeId: size185 },
      ]},
      { daysAgo: 71, custIdx: 3, discount: 0, paidRatio: 1, method: 'cash', lines: [
        { itemType: 'service' as const, prodIdx: null, jobId: jobPuncture, cat: 'tyre_repair' as const, desc: 'Puncture Repair (Auto Tube)', qty: 2, price: 100, catId: catAuto, brandId: brandCeat, typeId: typeTubeType, sizeId: size90 },
        { itemType: 'product' as const, prodIdx: 6, jobId: jobTubeReplace, cat: 'tyre_sale' as const, desc: 'CEAT Auto Tube 4.00-8', qty: 1, price: 350, catId: catAuto, brandId: brandCeat, typeId: typeTube, sizeId: size90 },
      ]},
      { daysAgo: 64, custIdx: 5, discount: 0, paidRatio: 1, method: 'upi', lines: [
        { itemType: 'service' as const, prodIdx: null, jobId: jobPuncture, cat: 'tyre_repair' as const, desc: 'Puncture Repair (Tubeless)', qty: 1, price: 120, catId: catBike, brandId: brandCeat, typeId: typeTubeless, sizeId: size90 },
      ]},
      { daysAgo: 56, custIdx: 4, discount: 200, paidRatio: 1, method: 'upi', lines: [
        { itemType: 'product' as const, prodIdx: 3, jobId: jobReselling, cat: 'tyre_sale' as const, desc: 'Bridgestone Turanza 195/55 R16', qty: 2, price: 6750, catId: catCar, brandId: brandBridgestone, typeId: typeRadial, sizeId: size195 },
      ]},
      { daysAgo: 50, custIdx: 6, discount: 0, paidRatio: 1, method: 'cash', lines: [
        { itemType: 'service' as const, prodIdx: null, jobId: jobResoling, cat: 'tyre_resole' as const, desc: 'Tyre Resoling (Pickup Tyre)', qty: 2, price: 1450, catId: catTruck, brandId: brandApollo, typeId: typeBias, sizeId: sizeTruck },
      ]},
      { daysAgo: 44, custIdx: 7, discount: 0, paidRatio: 1, method: 'cash', lines: [
        { itemType: 'product' as const, prodIdx: 1, jobId: jobReselling, cat: 'tyre_sale' as const, desc: 'CEAT Secura Zoom 90/90-18', qty: 1, price: 1780, catId: catBike, brandId: brandCeat, typeId: typeTubeless, sizeId: size90 },
      ]},
      { daysAgo: 40, custIdx: 2, discount: 300, paidRatio: 0.6, method: 'upi', lines: [
        { itemType: 'product' as const, prodIdx: 5, jobId: jobReselling, cat: 'tyre_sale' as const, desc: 'MRF Super Lug 10.00-20 (Resoled)', qty: 1, price: 8500, catId: catTruck, brandId: brandMrf, typeId: typeBias, sizeId: sizeTruck },
      ]},
      { daysAgo: 36, custIdx: 1, discount: 0, paidRatio: 1, method: 'cash', lines: [
        { itemType: 'service' as const, prodIdx: null, jobId: jobPuncture, cat: 'tyre_repair' as const, desc: 'Puncture Repair & Valve Check', qty: 1, price: 180, catId: catCar, brandId: brandApollo, typeId: typeTubeless, sizeId: size185 },
        { itemType: 'service' as const, prodIdx: null, jobId: jobBalancing, cat: 'other_service' as const, desc: 'Wheel Balancing', qty: 4, price: 300, catId: catCar, brandId: brandApollo, typeId: typeTubeless, sizeId: size185 },
      ]},
      { daysAgo: 31, custIdx: 3, discount: 0, paidRatio: 1, method: 'cash', lines: [
        { itemType: 'service' as const, prodIdx: null, jobId: jobResoling, cat: 'tyre_resole' as const, desc: 'Tyre Resoling (3-Wheeler)', qty: 3, price: 950, catId: catAuto, brandId: brandCeat, typeId: typeTubeType, sizeId: size90 },
      ]},
      { daysAgo: 25, custIdx: 0, discount: 50, paidRatio: 1, method: 'upi', lines: [
        { itemType: 'product' as const, prodIdx: 4, jobId: jobReselling, cat: 'tyre_sale' as const, desc: 'Michelin City Extra 90/90-18', qty: 1, price: 2300, catId: catBike, brandId: brandMichelin, typeId: typeTubeless, sizeId: size90 },
        { itemType: 'service' as const, prodIdx: null, jobId: jobFitting, cat: 'other_service' as const, desc: 'Tyre Fitting', qty: 1, price: 100, catId: catBike, brandId: brandMichelin, typeId: typeTubeless, sizeId: size90 },
      ]},
      { daysAgo: 21, custIdx: 5, discount: 0, paidRatio: 1, method: 'cash', lines: [
        { itemType: 'service' as const, prodIdx: null, jobId: jobPuncture, cat: 'tyre_repair' as const, desc: 'Puncture Repair (Bike)', qty: 2, price: 100, catId: catBike, brandId: brandMrf, typeId: typeTubeless, sizeId: size100 },
      ]},
      { daysAgo: 17, custIdx: 4, discount: 150, paidRatio: 1, method: 'card', lines: [
        { itemType: 'product' as const, prodIdx: 2, jobId: jobReselling, cat: 'tyre_sale' as const, desc: 'Apollo Amazer 4G Life 185/65 R15', qty: 2, price: 5100, catId: catCar, brandId: brandApollo, typeId: typeRadial, sizeId: size185 },
      ]},
      { daysAgo: 13, custIdx: 6, discount: 0, paidRatio: 0.5, method: 'upi', lines: [
        { itemType: 'service' as const, prodIdx: null, jobId: jobResoling, cat: 'tyre_resole' as const, desc: 'Tyre Resoling (LCV Pair)', qty: 2, price: 1650, catId: catTruck, brandId: brandMrf, typeId: typeBias, sizeId: sizeTruck },
      ]},
      { daysAgo: 9, custIdx: 7, discount: 0, paidRatio: 1, method: 'cash', lines: [
        { itemType: 'service' as const, prodIdx: null, jobId: jobTubeReplace, cat: 'tyre_repair' as const, desc: 'Tube Replacement', qty: 1, price: 380, catId: catBike, brandId: brandCeat, typeId: typeTube, sizeId: size90 },
        { itemType: 'service' as const, prodIdx: null, jobId: jobPuncture, cat: 'tyre_repair' as const, desc: 'Puncture Repair', qty: 1, price: 100, catId: catBike, brandId: brandCeat, typeId: typeTube, sizeId: size90 },
      ]},
      { daysAgo: 5, custIdx: 1, discount: 100, paidRatio: 1, method: 'upi', lines: [
        { itemType: 'product' as const, prodIdx: 3, jobId: jobReselling, cat: 'tyre_sale' as const, desc: 'Bridgestone Turanza 195/55 R16', qty: 1, price: 6750, catId: catCar, brandId: brandBridgestone, typeId: typeRadial, sizeId: size195 },
        { itemType: 'service' as const, prodIdx: null, jobId: jobBalancing, cat: 'other_service' as const, desc: 'Wheel Balancing', qty: 1, price: 350, catId: catCar, brandId: brandBridgestone, typeId: typeRadial, sizeId: size195 },
      ]},
      { daysAgo: 3, custIdx: 2, discount: 0, paidRatio: 0, method: 'cash', lines: [
        { itemType: 'service' as const, prodIdx: null, jobId: jobResoling, cat: 'tyre_resole' as const, desc: 'Tyre Resoling (Heavy Truck)', qty: 1, price: 2600, catId: catTruck, brandId: brandMrf, typeId: typeBias, sizeId: sizeTruck },
      ]},
      { daysAgo: 2, custIdx: 3, discount: 0, paidRatio: 1, method: 'cash', lines: [
        { itemType: 'product' as const, prodIdx: 6, jobId: jobTubeReplace, cat: 'tyre_sale' as const, desc: 'CEAT Auto Tube 4.00-8', qty: 2, price: 350, catId: catAuto, brandId: brandCeat, typeId: typeTube, sizeId: size90 },
        { itemType: 'service' as const, prodIdx: null, jobId: jobPuncture, cat: 'tyre_repair' as const, desc: 'Puncture Repair', qty: 1, price: 120, catId: catAuto, brandId: brandCeat, typeId: typeTube, sizeId: size90 },
      ]},
      { daysAgo: 1, custIdx: 0, discount: 50, paidRatio: 1, method: 'upi', lines: [
        { itemType: 'product' as const, prodIdx: 0, jobId: jobReselling, cat: 'tyre_sale' as const, desc: 'MRF Nylogrip Zapper 100/90-17', qty: 1, price: 1950, catId: catBike, brandId: brandMrf, typeId: typeTubeless, sizeId: size100 },
      ]},
      { daysAgo: 0, custIdx: 5, discount: 0, paidRatio: 1, method: 'upi', lines: [
        { itemType: 'service' as const, prodIdx: null, jobId: jobPuncture, cat: 'tyre_repair' as const, desc: 'Puncture Repair (Tubeless)', qty: 2, price: 120, catId: catBike, brandId: brandCeat, typeId: typeTubeless, sizeId: size90 },
        { itemType: 'service' as const, prodIdx: null, jobId: jobFitting, cat: 'other_service' as const, desc: 'Tyre Fitting & Air Check', qty: 1, price: 100, catId: catBike, brandId: brandCeat, typeId: typeTubeless, sizeId: size90 },
      ]},
      { daysAgo: 0, custIdx: 4, discount: 100, paidRatio: 0.5, method: 'cash', lines: [
        { itemType: 'service' as const, prodIdx: null, jobId: jobResoling, cat: 'tyre_resole' as const, desc: 'Tyre Resoling', qty: 1, price: 1500, catId: catCar, brandId: brandApollo, typeId: typeRadial, sizeId: size185 },
        { itemType: 'service' as const, prodIdx: null, jobId: jobBalancing, cat: 'other_service' as const, desc: 'Wheel Balancing', qty: 2, price: 350, catId: catCar, brandId: brandApollo, typeId: typeRadial, sizeId: size185 },
      ]},
    ];

    let seq = db.shopSettings.nextInvoiceNumber || 1;
    const prefix = db.shopSettings.invoicePrefix || 'ST';
    const existingNumbers = new Set(db.invoices.map((inv) => inv.invoiceNumber));

    for (const di of demoInvoices) {
      const cust = demoCustomers[di.custIdx];
      const custId = customerIds[di.custIdx];
      const invDate = daysAgoIso(di.daysAgo);

      let invNum = `${prefix}-${String(seq).padStart(4, '0')}`;
      while (existingNumbers.has(invNum)) {
        seq += 1;
        invNum = `${prefix}-${String(seq).padStart(4, '0')}`;
      }
      existingNumbers.add(invNum);
      seq += 1;

      const subtotal = di.lines.reduce((s, l) => s + l.qty * l.price, 0);
      const total = Math.max(0, subtotal - di.discount);
      const paid = Math.round(total * di.paidRatio);
      const status = paid === 0 ? 'unpaid' : paid >= total ? 'paid' : 'partial';

      const invId = nextId(db, 'invoices');
      db.invoices.push({
        id: invId,
        invoiceNumber: invNum,
        recordType: 'bill',
        receiptIssuedAt: null,
        billedAt: `${invDate}T12:00:00.000Z`,
        customerId: custId,
        customerName: cust.name,
        customerPhone: cust.phone,
        customerAddress: cust.addr,
        vehicleNumber: cust.veh,
        vehicleType: cust.type,
        invoiceDate: invDate,
        deliveryDate: null,
        isGstInvoice: false,
        gstRateApplied: 0,
        subtotal,
        discountAmount: di.discount,
        gstAmount: 0,
        totalAmount: total,
        amountPaid: paid,
        paymentStatus: status,
        notes: 'Sample 3-month demo bill',
        shareToken: randomHex(20),
        isDemo: true,
        createdBy: userId,
        createdAt: `${invDate}T12:00:00.000Z`,
        updatedAt: now,
      });

      for (const l of di.lines) {
        const prodId = l.prodIdx !== null ? productIds[l.prodIdx] : null;
        const unitCost = l.prodIdx !== null ? demoProducts[l.prodIdx].cost : null;
        db.invoiceItems.push({
          id: nextId(db, 'invoiceItems'),
          invoiceId: invId,
          itemType: l.itemType,
          productId: prodId,
          jobServiceTypeId: l.jobId,
          serviceCategory: l.cat,
          description: l.desc,
          categoryId: l.catId,
          brandId: l.brandId,
          tyreTypeId: l.typeId,
          sizeId: l.sizeId,
          tyreNumber: '',
          vehicleDetails: cust.veh,
          deliveryDate: null,
          jobNotes: '',
          quantity: l.qty,
          unitPrice: l.price,
          unitCostAtSale: unitCost,
          lineTotal: l.qty * l.price,
        });
      }

      if (paid > 0) {
        db.payments.push({
          id: nextId(db, 'payments'),
          paymentDate: invDate,
          direction: 'incoming',
          invoiceId: invId,
          purchaseId: null,
          amount: paid,
          paymentMethod: di.method,
          referenceNo: '',
          notes: 'Sample invoice payment',
          createdBy: userId,
          createdAt: `${invDate}T12:00:00.000Z`,
        });
      }

      db.invoiceAuditLogs.push({
        id: nextId(db, 'invoiceAuditLogs'),
        invoiceId: invId,
        action: 'created',
        summary: `Sample invoice ${invNum} created`,
        editedBy: userId,
        createdAt: `${invDate}T12:00:00.000Z`,
      });
    }

    db.shopSettings.nextInvoiceNumber = seq;
    db.shopSettings.updatedAt = now;

    return {
      message:
        '3 months of sample shop data loaded locally on this device! Explore Dashboard, Billing, Inventory, Purchases, Expenses, Sales History & Reports.',
    };
  });
}

export async function clearLocalDemoData(): Promise<{ message: string }> {
  return mutateLocalDb((db) => {
    const demoProductIds = new Set(db.products.filter((p) => p.isDemo).map((p) => p.id));
    const demoPurchaseIds = new Set(db.purchases.filter((p) => p.isDemo).map((p) => p.id));
    const demoInvoiceIds = new Set(db.invoices.filter((i) => i.isDemo).map((i) => i.id));

    db.invoices = db.invoices.filter((i) => !i.isDemo);
    db.invoiceItems = db.invoiceItems.filter((it) => !demoInvoiceIds.has(it.invoiceId));
    db.invoiceAuditLogs = db.invoiceAuditLogs.filter((l) => !demoInvoiceIds.has(l.invoiceId));

    db.purchases = db.purchases.filter((p) => !p.isDemo);
    db.purchaseItems = db.purchaseItems.filter((pi) => !demoPurchaseIds.has(pi.purchaseId));

    db.payments = db.payments.filter(
      (pmt) =>
        !(pmt.invoiceId && demoInvoiceIds.has(pmt.invoiceId)) &&
        !(pmt.purchaseId && demoPurchaseIds.has(pmt.purchaseId))
    );

    db.expenses = db.expenses.filter((e) => !e.isDemo);
    db.products = db.products.filter((p) => !p.isDemo);
    db.inventory = db.inventory.filter((inv) => !demoProductIds.has(inv.productId));
    db.inventoryHistory = db.inventoryHistory.filter((h) => !demoProductIds.has(h.productId));
    db.customers = db.customers.filter((c) => !c.isDemo);

    if (db.invoices.length === 0) {
      db.shopSettings.nextInvoiceNumber = 1;
      db.shopSettings.updatedAt = new Date().toISOString();
    }

    return {
      message:
        'All sample data has been deleted! Your real shop records, settings, and custom dropdowns remain intact on this device.',
    };
  });
}
