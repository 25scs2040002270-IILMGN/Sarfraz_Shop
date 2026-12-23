import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react';
import {
  CheckCircle2,
  Download,
  HardDrive,
  RefreshCw,
  ShieldAlert,
  Trash2,
  Upload,
  Usb,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { ConfirmDialog } from '../common/ConfirmDialog';
import {
  type BackupEnvelope,
  type BackupStatusInfo,
  exportBackupForPenDrive,
  getBackupStatus,
  parseAndValidateBackupFile,
  resetLocalDeviceDatabase,
  restoreBackupEnvelope,
} from '../../local/backup';

interface PenDriveBackupCardProps {
  onDataRestored?: () => Promise<void> | void;
}

function formatDateTime(iso: string | null): string {
  if (!iso) return 'Not backed up yet';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function PenDriveBackupCard({ onDataRestored }: PenDriveBackupCardProps) {
  const { refreshAuth } = useAuth();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [status, setStatus] = useState<BackupStatusInfo | null>(null);
  const [busy, setBusy] = useState(false);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [pendingRestore, setPendingRestore] = useState<BackupEnvelope | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  const loadStatus = useCallback(async () => {
    try {
      const info = await getBackupStatus();
      setStatus(info);
    } catch {
      // Ignore transient read issues
    }
  }, []);

  useEffect(() => {
    void loadStatus();
    const handler = () => void loadStatus();
    window.addEventListener('sarfraz-backup-updated', handler);
    return () => window.removeEventListener('sarfraz-backup-updated', handler);
  }, [loadStatus]);

  async function handleExport() {
    setBusy(true);
    setBanner(null);
    try {
      const res = await exportBackupForPenDrive();
      if (res.status === 'cancelled') {
        setBusy(false);
        return;
      }
      await loadStatus();
      setBanner({
        type: 'success',
        text: res.usedPicker
          ? `Backup saved as "${res.filename}"! Keep it safe on your pen drive.`
          : `Downloaded "${res.filename}" to your device Downloads folder — copy it to your pen drive for daily backup.`,
      });
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to export backup file.',
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleFileSelected(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setBanner(null);
    setBusy(true);
    try {
      const parsed = await parseAndValidateBackupFile(file);
      setPendingRestore(parsed);
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Could not read selected backup file.',
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmRestore() {
    if (!pendingRestore) return;
    setBusy(true);
    setBanner(null);
    try {
      const res = await restoreBackupEnvelope(pendingRestore);
      setPendingRestore(null);
      await refreshAuth();
      await loadStatus();
      await onDataRestored?.();
      setBanner({
        type: 'success',
        text: `Restored backup for "${res.shopName}" onto this device! All bills, receipts, inventory, purchases, expenses, and settings are ready.`,
      });
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to restore backup file.',
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmReset() {
    setBusy(true);
    setBanner(null);
    try {
      await resetLocalDeviceDatabase();
      setConfirmReset(false);
      await refreshAuth();
      await loadStatus();
      await onDataRestored?.();
      setBanner({
        type: 'success',
        text: 'Local device storage has been reset to factory defaults.',
      });
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to reset device data.',
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rounded-xl border-2 border-emerald-200 bg-gradient-to-br from-emerald-50/60 to-white p-5 sm:p-6 shadow-sm space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white">
            <Usb className="h-5 w-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base font-bold text-slate-900">
                Local Device Storage &amp; Pen Drive Backup
              </h3>
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800 border border-emerald-200">
                <HardDrive className="h-3 w-3" />
                Zero Online Storage
              </span>
            </div>
            <p className="text-xs text-slate-600 mt-1 max-w-2xl">
              All shop data (bills, service receipts, inventory, purchases, expenses, logo &amp; settings) is stored privately inside this phone or laptop — never in any online cloud database. Export a backup file daily to your pen drive and import it on any new phone or laptop if needed.
            </p>
          </div>
        </div>
      </div>

      {banner && (
        <div
          className={`flex items-center gap-2 rounded-lg border px-3.5 py-2.5 text-xs font-medium ${
            banner.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-rose-200 bg-rose-50 text-rose-800'
          }`}
        >
          {banner.type === 'success' ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : (
            <ShieldAlert className="h-4 w-4 shrink-0" />
          )}
          <span>{banner.text}</span>
        </div>
      )}

      {status && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <div className="rounded-lg border border-slate-200 bg-white p-3">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
              Last Pen Drive Export
            </p>
            <p className="mt-1 font-semibold text-slate-900">
              {formatDateTime(status.lastBackupAt)}
            </p>
            {status.lastBackupFilename && (
              <p className="text-[11px] text-slate-500 truncate mt-0.5">
                {status.lastBackupFilename}
              </p>
            )}
          </div>
          <div className="rounded-lg border border-slate-200 bg-white p-3">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
              Bills &amp; Receipts
            </p>
            <p className="mt-1 font-semibold text-slate-900">
              {status.counts.bills} Final Bills · {status.counts.receipts} Receipts
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-white p-3">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
              Stock &amp; Purchases
            </p>
            <p className="mt-1 font-semibold text-slate-900">
              {status.counts.products} Products · {status.counts.purchases} Purchases
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-white p-3">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
              Expenses &amp; Last Restore
            </p>
            <p className="mt-1 font-semibold text-slate-900">
              {status.counts.expenses} Expenses
            </p>
            {status.lastRestoredAt && (
              <p className="text-[11px] text-slate-500 truncate mt-0.5">
                Restored: {formatDateTime(status.lastRestoredAt)}
              </p>
            )}
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleExport()}
            className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60 shadow-sm"
          >
            <Download className="h-4 w-4" />
            {busy ? 'Working...' : 'Export Backup for Pen Drive (.json)'}
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-60 shadow-sm"
          >
            <Upload className="h-4 w-4 text-amber-600" />
            Import Backup from Pen Drive (.json)
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleFileSelected}
            className="hidden"
          />
        </div>

        <button
          type="button"
          disabled={busy}
          onClick={() => setConfirmReset(true)}
          className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium text-rose-600 hover:bg-rose-50 disabled:opacity-60"
        >
          <Trash2 className="h-3.5 w-3.5" />
          Clear All Device Data
        </button>
      </div>

      <ConfirmDialog
        open={pendingRestore !== null}
        title="Restore Pen Drive Backup"
        message={
          pendingRestore
            ? `Restore backup from "${pendingRestore.summary.shopName}" exported on ${formatDateTime(
                pendingRestore.exportedAt
              )}? This contains ${pendingRestore.summary.invoices} Final Bills, ${pendingRestore.summary.serviceReceipts} Service Receipts, ${pendingRestore.summary.products} Products, ${pendingRestore.summary.purchases} Purchases, and ${pendingRestore.summary.expenses} Expenses. Current data on this device will be replaced.`
            : ''
        }
        confirmLabel="Yes, Restore This Backup"
        busy={busy}
        onCancel={() => setPendingRestore(null)}
        onConfirm={() => void handleConfirmRestore()}
      />

      <ConfirmDialog
        open={confirmReset}
        title="Reset All Local Device Data"
        message="This deletes every bill, receipt, inventory item, purchase, expense, custom logo, and custom dropdown stored on this device. Make sure you have exported a backup to your pen drive first!"
        confirmLabel="Yes, Clear This Device"
        busy={busy}
        onCancel={() => setConfirmReset(false)}
        onConfirm={() => void handleConfirmReset()}
      />
    </section>
  );
}

export function CompactBackupRestoreButton({
  onRestored,
}: {
  onRestored?: () => Promise<void> | void;
}) {
  const { refreshAuth } = useAuth();
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<BackupEnvelope | null>(null);

  async function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError(null);
    setBusy(true);
    try {
      const parsed = await parseAndValidateBackupFile(file);
      setPending(parsed);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid backup file.');
    } finally {
      setBusy(false);
    }
  }

  async function handleRestoreConfirm() {
    if (!pending) return;
    setBusy(true);
    setError(null);
    try {
      await restoreBackupEnvelope(pending);
      setPending(null);
      await refreshAuth();
      await onRestored?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Restore failed.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2">
      <button
        type="button"
        disabled={busy}
        onClick={() => fileRef.current?.click()}
        className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-emerald-300 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-60 transition-colors"
      >
        <RefreshCw className="h-3.5 w-3.5" />
        Restore Pen Drive Backup (.json)
      </button>
      <input
        ref={fileRef}
        type="file"
        accept=".json,application/json"
        onChange={handleFileChange}
        className="hidden"
      />
      {error && (
        <p className="text-[11px] font-medium text-rose-600 text-center">{error}</p>
      )}
      <ConfirmDialog
        open={pending !== null}
        title="Restore Pen Drive Backup"
        message={
          pending
            ? `Import ${pending.summary.invoices} Bills, ${pending.summary.serviceReceipts} Receipts, ${pending.summary.products} Products, and ${pending.summary.expenses} Expenses exported on ${formatDateTime(
                pending.exportedAt
              )} onto this device?`
            : ''
        }
        confirmLabel="Restore & Open Shop"
        busy={busy}
        onCancel={() => setPending(null)}
        onConfirm={() => void handleRestoreConfirm()}
      />
    </div>
  );
}
