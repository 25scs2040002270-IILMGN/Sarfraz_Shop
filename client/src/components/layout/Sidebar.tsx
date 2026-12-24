import { useEffect, useState } from 'react';
import { NavLink } from 'react-router-dom';
import {
  BarChart3,
  Download,
  FileSpreadsheet,
  History,
  LayoutDashboard,
  LogOut,
  Package,
  Receipt,
  Settings,
  ShoppingBag,
  Usb,
  Wrench,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { exportBackupForPenDrive, getBackupStatus } from '../../local/backup';
import { InstallAppButton } from '../pwa/InstallAppButton';

interface SidebarProps {
  isOpen: boolean;
  onClose: () => void;
}

const navItems = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/billing', label: 'Billing & Invoices', icon: Receipt },
  { to: '/inventory', label: 'Inventory Management', icon: Package },
  { to: '/purchases', label: 'Purchase Management', icon: ShoppingBag },
  { to: '/sales', label: 'Sales History', icon: History },
  { to: '/expenses', label: 'Expenses', icon: FileSpreadsheet },
  { to: '/reports', label: 'Business Reports', icon: BarChart3 },
  { to: '/settings', label: 'Settings', icon: Settings },
];

export function Sidebar({ isOpen, onClose }: SidebarProps) {
  const { shopInfo, logout } = useAuth();
  const [lastBackupAt, setLastBackupAt] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    const refresh = () => {
      getBackupStatus()
        .then((s) => setLastBackupAt(s.lastBackupAt))
        .catch(() => {});
    };
    refresh();
    window.addEventListener('sarfraz-backup-updated', refresh);
    return () => window.removeEventListener('sarfraz-backup-updated', refresh);
  }, []);

  async function handleQuickExport() {
    setExporting(true);
    try {
      await exportBackupForPenDrive();
    } finally {
      setExporting(false);
    }
  }

  return (
    <>
      {isOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-900/50 lg:hidden"
          onClick={onClose}
          aria-hidden="true"
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-64 flex-col bg-slate-900 text-slate-100 transition-transform duration-200 lg:static lg:translate-x-0 ${
          isOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex items-center justify-between gap-3 border-b border-slate-800 px-4 py-4">
          <div className="flex items-center gap-2.5 min-w-0">
            {shopInfo.logoDataUrl ? (
              <img
                src={shopInfo.logoDataUrl}
                alt={shopInfo.shopName}
                className="h-10 w-auto max-w-[100px] rounded-lg object-contain bg-white px-1 py-0.5 shrink-0"
              />
            ) : (
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-amber-500 text-slate-950">
                <Wrench className="h-5 w-5" />
              </div>
            )}
            <div className="min-w-0">
              <p className="truncate text-sm font-bold text-white leading-tight">
                SARFRAZ Tyres
              </p>
              <p className="truncate text-[11px] text-slate-400">
                Resole &amp; Repair Shop
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white lg:hidden"
            aria-label="Close navigation menu"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                onClick={onClose}
                className={({ isActive }) =>
                  `flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                    isActive
                      ? 'bg-amber-500 text-slate-950 shadow-sm'
                      : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                  }`
                }
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className="border-t border-slate-800 p-3 space-y-2.5">
          <InstallAppButton variant="sidebar" />

          <div className="rounded-lg bg-slate-800/80 px-3 py-2.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-400">
                <Usb className="h-3.5 w-3.5" />
                Pen Drive Backup
              </span>
              <span className="text-[10px] text-slate-400">
                {lastBackupAt ? new Date(lastBackupAt).toLocaleDateString('en-IN') : 'Not yet'}
              </span>
            </div>
            <button
              type="button"
              disabled={exporting}
              onClick={() => void handleQuickExport()}
              className="flex w-full items-center justify-center gap-1.5 rounded-md bg-emerald-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-emerald-500 disabled:opacity-60 transition-colors"
            >
              <Download className="h-3.5 w-3.5" />
              {exporting ? 'Saving...' : 'Export Backup'}
            </button>
          </div>

          <div className="rounded-lg bg-slate-800/80 px-3 py-2">
            <p className="text-[11px] font-medium text-slate-400">GST Status</p>
            <p className="mt-0.5 text-xs font-semibold text-amber-400">
              {shopInfo.isGstRegistered ? 'GST Registered' : 'Unregistered (Non-GST)'}
            </p>
          </div>

          <button
            type="button"
            onClick={() => void logout()}
            className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-slate-300 hover:bg-rose-500/15 hover:text-rose-300 transition-colors"
          >
            <LogOut className="h-4 w-4 shrink-0" />
            <span>Logout</span>
          </button>
        </div>
      </aside>
    </>
  );
}
