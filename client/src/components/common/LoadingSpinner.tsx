export function LoadingSpinner({ label = 'Loading...' }: { label?: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 py-8 text-slate-500">
      <div className="h-7 w-7 animate-spin rounded-full border-2 border-slate-300 border-t-amber-600" />
      <span className="text-sm font-medium">{label}</span>
    </div>
  );
}
