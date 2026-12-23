import { HardDrive, MapPin, Menu, ShieldCheck } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

interface TopbarProps {
  onMenuClick: () => void;
}

export function Topbar({ onMenuClick }: TopbarProps) {
  const { user, shopInfo } = useAuth();

  return (
    <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 sm:px-6">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onMenuClick}
          className="inline-flex items-center justify-center rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50 lg:hidden"
          aria-label="Open navigation menu"
        >
          <Menu className="h-5 w-5" />
        </button>

        <div className="min-w-0">
          <h1 className="truncate text-sm sm:text-base font-semibold text-slate-900">
            {shopInfo.shopName}
          </h1>
          <p className="hidden sm:flex items-center gap-1 truncate text-xs text-slate-500">
            <MapPin className="h-3 w-3 shrink-0 text-slate-400" />
            <span className="truncate">{shopInfo.shopAddress}</span>
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
        <span
          className="hidden sm:inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700 border border-emerald-200"
          title="All business data stays locally on this device — zero cloud database storage"
        >
          <HardDrive className="h-3 w-3 shrink-0" />
          Local Device
        </span>

        <span
          className={`hidden md:inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium ${
            shopInfo.isGstRegistered
              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
              : 'bg-slate-100 text-slate-700 border border-slate-200'
          }`}
        >
          {shopInfo.isGstRegistered ? 'GST Enabled' : 'Non-GST Mode'}
        </span>

        <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5">
          <ShieldCheck className="h-4 w-4 text-amber-600 shrink-0" />
          <div className="text-left leading-tight">
            <p className="text-xs font-semibold text-slate-800">{user?.fullName}</p>
            <p className="text-[10px] uppercase tracking-wider text-slate-500">Owner</p>
          </div>
        </div>
      </div>
    </header>
  );
}
