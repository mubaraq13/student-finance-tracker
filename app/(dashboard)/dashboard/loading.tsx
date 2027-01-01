export default function DashboardLoading() {
  return (
    <div
      aria-busy="true"
      aria-live="polite"
      className="space-y-8 pb-24 md:pb-8"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[var(--border-subtle)] pb-5">
        <div className="space-y-2">
          <div className="h-7 w-52 rounded-[6px] bg-[var(--bg-surface-subtle)]" />
          <div className="h-4 w-40 rounded-[6px] bg-[var(--bg-surface-subtle)]" />
        </div>
        <div className="h-11 w-32 rounded-[10px] bg-[var(--bg-surface-subtle)]" />
      </div>

      <p className="text-sm text-[var(--text-secondary)]">
        Memuat data keuangan...
      </p>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 surface-panel p-6 space-y-5">
          <div className="h-4 w-44 rounded-[6px] bg-[var(--bg-surface-subtle)]" />
          <div className="h-10 w-64 rounded-[6px] bg-[var(--bg-surface-hover)]" />
          <div className="h-3 w-full rounded-[6px] bg-[var(--bg-surface-subtle)]" />
          <div className="flex gap-3 pt-2">
            <div className="h-11 w-40 rounded-[10px] bg-[var(--bg-surface-hover)]" />
            <div className="h-11 w-36 rounded-[10px] bg-[var(--bg-surface-subtle)]" />
          </div>
        </div>
        <div className="lg:col-span-4 surface-panel p-6 space-y-4">
          <div className="h-5 w-40 rounded-[6px] bg-[var(--bg-surface-subtle)]" />
          <div className="h-12 w-full rounded-[6px] bg-[var(--bg-surface-subtle)]" />
          <div className="h-12 w-full rounded-[6px] bg-[var(--bg-surface-subtle)]" />
          <div className="h-12 w-full rounded-[6px] bg-[var(--bg-surface-subtle)]" />
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="surface-panel p-6 h-[300px] bg-[var(--bg-surface)]" />
        <div className="surface-panel p-6 h-[300px] bg-[var(--bg-surface)]" />
      </div>
    </div>
  );
}