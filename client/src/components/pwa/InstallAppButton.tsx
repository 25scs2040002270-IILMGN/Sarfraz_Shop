import { useEffect, useState } from 'react';
import { Smartphone } from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let deferredPrompt: BeforeInstallPromptEvent | null = null;
const listeners = new Set<() => void>();

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e as BeforeInstallPromptEvent;
    listeners.forEach((fn) => fn());
  });
  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    listeners.forEach((fn) => fn());
  });
}

function isRunningStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = navigator as Navigator & { standalone?: boolean };
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    nav.standalone === true
  );
}

function isIosDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /iphone|ipad|ipod/i.test(navigator.userAgent);
}

export function InstallAppButton({ variant = 'card' }: { variant?: 'card' | 'sidebar' }) {
  const [canInstallPrompt, setCanInstallPrompt] = useState(Boolean(deferredPrompt));
  const [standalone, setStandalone] = useState(isRunningStandalone());
  const [showHint, setShowHint] = useState(false);

  useEffect(() => {
    const sync = () => {
      setCanInstallPrompt(Boolean(deferredPrompt));
      setStandalone(isRunningStandalone());
    };
    listeners.add(sync);
    return () => {
      listeners.delete(sync);
    };
  }, []);

  if (standalone) {
    return null;
  }

  async function handleClick() {
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const res = await deferredPrompt.userChoice;
      if (res.outcome === 'accepted') {
        deferredPrompt = null;
        setCanInstallPrompt(false);
        setStandalone(true);
      }
      return;
    }
    setShowHint((prev) => !prev);
  }

  const manualHint = isIosDevice()
    ? 'Tap Share (box with arrow) at bottom of Safari, then choose "Add to Home Screen".'
    : 'Open Chrome ⋮ menu at top-right and tap "Install app" or "Add to Home screen".';

  if (variant === 'sidebar') {
    return (
      <div className="space-y-1.5">
        <button
          type="button"
          onClick={() => void handleClick()}
          className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-amber-400/40 bg-amber-500/15 px-3 py-2 text-xs font-semibold text-amber-300 hover:bg-amber-500/25 transition-colors"
        >
          <Smartphone className="h-3.5 w-3.5 shrink-0" />
          <span>{canInstallPrompt ? 'Install Phone App' : 'Add to Phone Screen'}</span>
        </button>
        {showHint && (
          <p className="rounded bg-slate-800 px-2.5 py-1.5 text-[10px] leading-relaxed text-slate-300">
            {manualHint}
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-1.5">
      <button
        type="button"
        onClick={() => void handleClick()}
        className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 transition-colors"
      >
        <Smartphone className="h-3.5 w-3.5 text-amber-600" />
        <span>
          {canInstallPrompt
            ? 'Install as Phone / Desktop App'
            : 'Add App Icon to Phone Home Screen'}
        </span>
      </button>
      {showHint && (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-900 text-center">
          {manualHint}
        </p>
      )}
    </div>
  );
}
