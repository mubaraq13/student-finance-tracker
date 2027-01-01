"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import ThemeToggle from "@/components/shared/ThemeToggle";

interface DashboardShellProps {
  children: React.ReactNode;
  userInitials: string;
  userDisplayName: string;
  signOutAction: () => Promise<void>;
}

interface NavItem {
  href: string;
  label: string;
  mobileLabel: string;
  group: "Keuangan" | "Analisis";
  icon: React.ReactNode;
}

const NAV_ITEMS: NavItem[] = [
  {
    href: "/dashboard",
    label: "Ringkasan",
    mobileLabel: "Ringkas",
    group: "Keuangan",
    icon: (
      <svg
        width="20"
        height="20"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <rect x="3" y="3" width="7" height="9" rx="1.5" />
        <rect x="14" y="3" width="7" height="5" rx="1.5" />
        <rect x="14" y="12" width="7" height="9" rx="1.5" />
        <rect x="3" y="16" width="7" height="5" rx="1.5" />
      </svg>
    ),
  },
  {
    href: "/transactions",
    label: "Transaksi",
    mobileLabel: "Transaksi",
    group: "Keuangan",
    icon: (
      <svg
        width="20"
        height="20"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M7 10h14l-4-4" />
        <path d="M17 14H3l4 4" />
      </svg>
    ),
  },
  {
    href: "/accounts",
    label: "Akun Kas",
    mobileLabel: "Akun",
    group: "Keuangan",
    icon: (
      <svg
        width="20"
        height="20"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M19 7V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" />
        <path d="M16 12h5v4h-5a2 2 0 0 1 0-4z" />
      </svg>
    ),
  },
  {
    href: "/categories",
    label: "Kategori",
    mobileLabel: "Kategori",
    group: "Analisis",
    icon: (
      <svg
        width="20"
        height="20"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M12 2H2v10l9.29 9.29a1 1 0 0 0 1.42 0l7.58-7.58a1 1 0 0 0 0-1.42L12 2z" />
        <circle cx="7" cy="7" r="1.25" />
      </svg>
    ),
  },
  {
    href: "/reports",
    label: "Laporan",
    mobileLabel: "Laporan",
    group: "Analisis",
    icon: (
      <svg
        width="20"
        height="20"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M4 20h16" />
        <path d="M7 16V10" />
        <path d="M12 16V6" />
        <path d="M17 16v-4" />
      </svg>
    ),
  },
];

const NAV_GROUPS: Array<"Keuangan" | "Analisis"> = ["Keuangan", "Analisis"];

export default function DashboardShell({
  children,
  userInitials,
  userDisplayName,
  signOutAction,
}: DashboardShellProps) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);

  function isRouteActive(href: string) {
    return pathname === href || pathname.startsWith(`${href}/`);
  }

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] flex flex-col lg:flex-row">
      {/* Desktop Sidebar (240px / 72px collapsible) */}
      <aside
        aria-label="Navigasi utama desktop"
        className={`hidden lg:flex lg:flex-col lg:sticky lg:top-0 lg:h-screen shrink-0 bg-[var(--bg-surface)] border-r border-[var(--border-subtle)] theme-transition ${
          collapsed ? "w-[72px]" : "w-[240px]"
        }`}
      >
        <div className="h-16 px-3 flex items-center justify-between border-b border-[var(--border-subtle)]">
          <Link
            href="/dashboard"
            aria-label="Beranda SakuKampus"
            className={`font-heading font-bold text-[var(--text-primary)] tracking-tight min-h-[44px] inline-flex items-center rounded-[10px] px-2 ${
              collapsed ? "justify-center w-full" : "text-lg"
            }`}
          >
            {collapsed ? "SK" : "SakuKampus"}
          </Link>

          {!collapsed && (
            <button
              type="button"
              aria-expanded={!collapsed}
              aria-label="Ciutkan navigasi"
              onClick={() => setCollapsed(true)}
              className="theme-transition inline-flex items-center justify-center min-h-[44px] min-w-[44px] rounded-[10px] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-subtle)] hover:text-[var(--text-primary)]"
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.75"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M15 18l-6-6 6-6" />
              </svg>
            </button>
          )}
        </div>

        {collapsed && (
          <div className="px-3 pt-3 flex justify-center">
            <button
              type="button"
              aria-expanded={!collapsed}
              aria-label="Perluas navigasi"
              onClick={() => setCollapsed(false)}
              className="theme-transition inline-flex items-center justify-center min-h-[44px] min-w-[44px] rounded-[10px] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-subtle)] hover:text-[var(--text-primary)]"
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.75"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M9 18l6-6-6-6" />
              </svg>
            </button>
          </div>
        )}

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-6">
          {NAV_GROUPS.map((groupName) => (
            <div key={groupName} className="space-y-1.5">
              {!collapsed && (
                <p className="px-3 text-xs font-medium text-[var(--text-muted)]">
                  {groupName}
                </p>
              )}
              <ul className="space-y-1">
                {NAV_ITEMS.filter((item) => item.group === groupName).map(
                  (item) => {
                    const active = isRouteActive(item.href);
                    return (
                      <li key={item.href}>
                        <Link
                          href={item.href}
                          title={collapsed ? item.label : undefined}
                          aria-label={item.label}
                          aria-current={active ? "page" : undefined}
                          className={`theme-transition relative flex items-center gap-3 min-h-[44px] rounded-[10px] px-3 text-sm ${
                            collapsed ? "justify-center px-0" : ""
                          } ${
                            active
                              ? "bg-[var(--color-primary-soft)] text-[var(--color-primary)] font-semibold"
                              : "text-[var(--text-secondary)] hover:bg-[var(--bg-surface-subtle)] hover:text-[var(--text-primary)] font-medium"
                          }`}
                        >
                          {active && (
                            <span
                              aria-hidden="true"
                              className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r-[3px] bg-[var(--color-primary)]"
                            />
                          )}
                          <span className="shrink-0">{item.icon}</span>
                          {!collapsed && (
                            <span className="truncate">{item.label}</span>
                          )}
                        </Link>
                      </li>
                    );
                  }
                )}
              </ul>
            </div>
          ))}
        </nav>

        <div className="p-3 border-t border-[var(--border-subtle)] space-y-2">
          <div
            className={`flex items-center gap-2.5 px-2 py-1.5 ${
              collapsed ? "justify-center px-0" : ""
            }`}
          >
            <span
              aria-hidden="true"
              className="w-9 h-9 rounded-[10px] bg-[var(--bg-surface-subtle)] border border-[var(--border-subtle)] text-[var(--text-primary)] font-heading font-semibold text-xs inline-flex items-center justify-center shrink-0"
            >
              {userInitials}
            </span>
            {!collapsed && (
              <p className="text-xs font-medium text-[var(--text-secondary)] truncate">
                {userDisplayName}
              </p>
            )}
          </div>

          <form action={signOutAction}>
            <button
              type="submit"
              title={collapsed ? "Keluar akun" : undefined}
              aria-label="Keluar dari akun"
              className={`theme-transition w-full min-h-[44px] rounded-[10px] border border-[var(--border-subtle)] text-sm font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-surface-subtle)] hover:text-[var(--text-primary)] inline-flex items-center gap-2.5 px-3 ${
                collapsed ? "justify-center px-0" : ""
              }`}
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.75"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                <path d="M16 17l5-5-5-5" />
                <path d="M21 12H9" />
              </svg>
              {!collapsed && <span>Keluar</span>}
            </button>
          </form>
        </div>
      </aside>

      {/* Kolom Konten Utama */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Utility Bar (Mobile & Desktop) */}
        <header className="sticky top-0 z-20 h-16 bg-[var(--bg-surface)] border-b border-[var(--border-subtle)] px-4 sm:px-6 flex items-center justify-between gap-3 theme-transition">
          <div className="flex items-center gap-2 min-w-0">
            <Link
              href="/dashboard"
              className="lg:hidden font-heading font-bold text-lg text-[var(--text-primary)] tracking-tight min-h-[44px] inline-flex items-center"
            >
              SakuKampus
            </Link>
            <p className="hidden lg:block text-sm text-[var(--text-secondary)] truncate">
              Buku kas harian mahasiswa
            </p>
          </div>

          <div className="flex items-center gap-2">
            <ThemeToggle />

            <span
              title={userDisplayName}
              aria-label={`Akun aktif ${userDisplayName}`}
              className="lg:hidden w-11 h-11 rounded-[10px] bg-[var(--bg-surface-subtle)] border border-[var(--border-subtle)] text-[var(--text-primary)] font-heading font-semibold text-xs inline-flex items-center justify-center shrink-0"
            >
              {userInitials}
            </span>

            <form action={signOutAction} className="lg:hidden">
              <button
                type="submit"
                aria-label="Keluar dari akun"
                className="theme-transition inline-flex items-center justify-center min-h-[44px] min-w-[44px] rounded-[10px] border border-[var(--border-interactive)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-surface-subtle)]"
              >
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.75"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                  <path d="M16 17l5-5-5-5" />
                  <path d="M21 12H9" />
                </svg>
              </button>
            </form>
          </div>
        </header>

        <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
          {children}
        </main>
      </div>

      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Navigasi utama mobile"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-[var(--bg-surface)] border-t border-[var(--border-subtle)] theme-transition"
      >
        <ul className="grid grid-cols-5">
          {NAV_ITEMS.map((item) => {
            const active = isRouteActive(item.href);
            return (
              <li key={item.href}>
                <Link
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={`relative flex flex-col items-center justify-center min-h-[58px] px-1 text-[11px] leading-tight transition-colors ${
                    active
                      ? "text-[var(--color-primary)] font-semibold bg-[var(--color-primary-soft)]"
                      : "text-[var(--text-secondary)] font-medium hover:text-[var(--text-primary)]"
                  }`}
                >
                  {active && (
                    <span
                      aria-hidden="true"
                      className="absolute top-0 inset-x-2 h-[3px] rounded-b-[3px] bg-[var(--color-primary)]"
                    />
                  )}
                  <span className="mb-1">{item.icon}</span>
                  <span className="truncate max-w-full">{item.mobileLabel}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}