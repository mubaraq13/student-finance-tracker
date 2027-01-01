export default function ReportsLoading() {
  return (
    <div
      aria-busy="true"
      aria-live="polite"
      className="space-y-8 pb-24 md:pb-8"
    >
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-[var(--border-subtle)] pb-5">
        <div className="space-y-2">
          <div className="h-7 w-60 rounded-[6px] bg-[var(--bg-surface-subtle)]" />
          <div className="h-4 w-72 rounded-[6px] bg-[var(--bg-surface-subtle)]" />
        </div>
        <div className="h-11 w-44 rounded-[10px] bg-[var(--bg-surface-subtle)]" />
      </div>

      <p className="text-sm text-[var(--text-secondary)]">
        Memuat laporan dan arsip tutup buku...
      </p>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 surface-panel p-6 h-44" />
        <div className="lg:col-span-7 surface-panel p-6 h-44" />
      </div>

      <div className="surface-panel p-6 h-[320px]" />
    </div>
  );
}