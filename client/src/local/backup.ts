import {
  type LocalDatabaseSnapshot,
  createDefaultSnapshot,
  getLocalDb,
  mutateLocalDb,
  replaceLocalDb,
  setStoredSessionUserId,
} from './db';

export interface BackupEnvelope {
  app: 'SARFRAZ Tyres Management';
  format: 'sarfraz-tyres-backup';
  formatVersion: 1;
  exportedAt: string;
  deviceHint: string;
  summary: {
    shopName: string;
    invoices: number;
    serviceReceipts: number;
    products: number;
    purchases: number;
    expenses: number;
    customers: number;
  };
  data: LocalDatabaseSnapshot;
}

export interface BackupStatusInfo {
  lastBackupAt: string | null;
  lastBackupFilename: string | null;
  lastRestoredAt: string | null;
  counts: {
    bills: number;
    receipts: number;
    products: number;
    purchases: number;
    expenses: number;
  };
}

function todayStamp(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

export async function getBackupStatus(): Promise<BackupStatusInfo> {
  const db = await getLocalDb();
  return {
    lastBackupAt: db.backupMeta?.lastBackupAt ?? null,
    lastBackupFilename: db.backupMeta?.lastBackupFilename ?? null,
    lastRestoredAt: db.backupMeta?.lastRestoredAt ?? null,
    counts: {
      bills: db.invoices.filter((i) => i.recordType === 'bill').length,
      receipts: db.invoices.filter((i) => i.recordType === 'receipt').length,
      products: db.products.length,
      purchases: db.purchases.length,
      expenses: db.expenses.length,
    },
  };
}

export async function buildBackupEnvelope(): Promise<{
  envelope: BackupEnvelope;
  filename: string;
  jsonText: string;
}> {
  const db = await getLocalDb();
  const filename = `sarfraz-tyres-backup-${todayStamp()}.json`;
  const nowIso = new Date().toISOString();

  const envelope: BackupEnvelope = {
    app: 'SARFRAZ Tyres Management',
    format: 'sarfraz-tyres-backup',
    formatVersion: 1,
    exportedAt: nowIso,
    deviceHint: typeof navigator !== 'undefined' ? navigator.platform || 'Local Device' : 'Local Device',
    summary: {
      shopName: db.shopSettings.shopName,
      invoices: db.invoices.filter((i) => i.recordType === 'bill').length,
      serviceReceipts: db.invoices.filter((i) => i.recordType === 'receipt').length,
      products: db.products.length,
      purchases: db.purchases.length,
      expenses: db.expenses.length,
      customers: db.customers.length,
    },
    data: structuredClone(db),
  };

  return {
    envelope,
    filename,
    jsonText: JSON.stringify(envelope, null, 2),
  };
}

interface SaveFilePickerWindow extends Window {
  showSaveFilePicker?: (options: {
    suggestedName?: string;
    types?: Array<{ description: string; accept: Record<string, string[]> }>;
  }) => Promise<{
    name?: string;
    createWritable: () => Promise<{
      write: (data: string | Blob) => Promise<void>;
      close: () => Promise<void>;
    }>;
  }>;
}

export async function exportBackupForPenDrive(): Promise<{
  status: 'saved' | 'cancelled';
  filename?: string;
  exportedAt?: string;
  usedPicker?: boolean;
}> {
  const { envelope, filename, jsonText } = await buildBackupEnvelope();
  const win = window as SaveFilePickerWindow;
  let savedFilename = filename;
  let usedPicker = false;

  if (typeof win.showSaveFilePicker === 'function') {
    try {
      const handle = await win.showSaveFilePicker({
        suggestedName: filename,
        types: [
          {
            description: 'SARFRAZ Tyres Backup File (.json)',
            accept: { 'application/json': ['.json'] },
          },
        ],
      });
      const writable = await handle.createWritable();
      await writable.write(jsonText);
      await writable.close();
      savedFilename = handle.name || filename;
      usedPicker = true;
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return { status: 'cancelled' };
      }
      // Fall back to browser download if File System Access API fails on specific environment
      usedPicker = false;
    }
  }

  if (!usedPicker) {
    const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  await mutateLocalDb((db) => {
    db.backupMeta = {
      ...(db.backupMeta ?? { lastBackupAt: null, lastBackupFilename: null, lastRestoredAt: null }),
      lastBackupAt: envelope.exportedAt,
      lastBackupFilename: savedFilename,
    };
  });

  window.dispatchEvent(new CustomEvent('sarfraz-backup-updated'));
  return {
    status: 'saved',
    filename: savedFilename,
    exportedAt: envelope.exportedAt,
    usedPicker,
  };
}

export async function parseAndValidateBackupFile(file: File): Promise<BackupEnvelope> {
  const text = await file.text();
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('Invalid backup file. Please choose a valid .json backup exported from this app.');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Backup file format is empty or invalid.');
  }

  const candidate = parsed as Partial<BackupEnvelope>;
  if (candidate.format !== 'sarfraz-tyres-backup' || candidate.formatVersion !== 1 || !candidate.data) {
    throw new Error(
      'This file is not a valid SARFRAZ Tyres pen-drive backup (.json). Please select the correct backup file.'
    );
  }

  const d = candidate.data as Partial<LocalDatabaseSnapshot>;
  const requiredArrays: Array<keyof LocalDatabaseSnapshot> = [
    'users',
    'categories',
    'brands',
    'types',
    'sizes',
    'jobTypes',
    'customers',
    'products',
    'inventory',
    'inventoryHistory',
    'purchases',
    'purchaseItems',
    'invoices',
    'invoiceItems',
    'payments',
    'invoiceAuditLogs',
    'expenses',
  ];

  for (const key of requiredArrays) {
    if (!Array.isArray(d[key])) {
      throw new Error(`Backup file is missing required "${String(key)}" data and cannot be restored.`);
    }
  }

  if (!d.shopSettings || typeof d.shopSettings !== 'object' || !d.users || d.users.length === 0) {
    throw new Error('Backup file is missing shop settings or owner account data.');
  }

  return candidate as BackupEnvelope;
}

export async function restoreBackupEnvelope(envelope: BackupEnvelope): Promise<{
  restoredAt: string;
  shopName: string;
}> {
  const now = new Date().toISOString();
  const data = structuredClone(envelope.data);
  data.backupMeta = {
    lastBackupAt: data.backupMeta?.lastBackupAt ?? envelope.exportedAt,
    lastBackupFilename: data.backupMeta?.lastBackupFilename ?? null,
    lastRestoredAt: now,
  };

  await replaceLocalDb(data);

  const activeOwner = data.users.find((u) => u.isActive) ?? data.users[0];
  if (activeOwner) {
    setStoredSessionUserId(activeOwner.id);
  }

  window.dispatchEvent(new CustomEvent('sarfraz-backup-updated'));
  return {
    restoredAt: now,
    shopName: data.shopSettings.shopName,
  };
}

export async function resetLocalDeviceDatabase(): Promise<void> {
  const fresh = await createDefaultSnapshot();
  await replaceLocalDb(fresh);
  const owner = fresh.users[0];
  if (owner) {
    setStoredSessionUserId(owner.id);
  }
  window.dispatchEvent(new CustomEvent('sarfraz-backup-updated'));
}
