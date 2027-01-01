"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  ArrowLeftRight,
  Wallet,
  Tags,
  BarChart3,
} from "lucide-react";

const navItems = [
  { name: "Dashboard", shortName: "Dashboard", href: "/dashboard", icon: LayoutDashboard },
  { name: "Transaksi", shortName: "Transaksi", href: "/transactions", icon: ArrowLeftRight },
  { name: "Akun Kas", shortName: "Akun Kas", href: "/accounts", icon: Wallet },
  { name: "Kategori", shortName: "Kategori", href: "/categories", icon: Tags },
  { name: "Laporan", shortName: "Laporan", href: "/reports", icon: BarChart3 },
];

export function DesktopNavLinks() {
  const pathname = usePathname();

  return (
    <nav aria-label="Menu Utama" className="flex-1 p-3 space-y-1 overflow-y-auto">
      {navItems.map((item) => {
        const Icon = item.icon;
        const isActive =
          pathname === item.href || pathname.startsWith(`${item.href}/`);

        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={isActive ? "page" : undefined}
            className={`flex items-center justify-between gap-3 px-3.5 py-2.5 min-h-[44px] rounded-xl text-sm font-semibold transition-colors ${
              isActive
                ? "bg-[#123C32] text-white"
                : "text-[#4A5450] hover:bg-[#EEF1EC] hover:text-[#252B28]"
            }`}
          >
            <span className="flex items-center gap-3 min-w-0">
              <Icon size={18} className="shrink-0" />
              <span className="truncate">{item.name}</span>
            </span>
            {isActive && (
              <span
                aria-hidden="true"
                className="w-2 h-2 rounded-full bg-[#B8D978] shrink-0"
              />
            )}
          </Link>
        );
      })}
    </nav>
  );
}

export function MobileBottomNav() {
  const pathname = usePathname();

  return (
    <nav
      aria-label="Navigasi Mobile"
      className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white border-t border-[#DCE1DC] pb-[env(safe-area-inset-bottom)] shadow-[0_-2px_10px_rgba(0,0,0,0.05)]"
    >
      <div className="grid grid-cols-5 h-16">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive =
            pathname === item.href || pathname.startsWith(`${item.href}/`);

          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={isActive ? "page" : undefined}
              className={`relative flex flex-col items-center justify-center gap-1 px-1 transition-colors ${
                isActive
                  ? "text-[#123C32]"
                  : "text-[#4A5450] hover:text-[#252B28]"
              }`}
            >
              {isActive && (
                <span
                  aria-hidden="true"
                  className="absolute top-0 inset-x-3 h-0.5 rounded-full bg-[#123C32]"
                />
              )}
              <span
                className={`p-1.5 rounded-lg transition-colors ${
                  isActive ? "bg-[#E3EDE9]" : ""
                }`}
              >
                <Icon size={18} />
              </span>
              <span className="text-[10px] font-semibold leading-none truncate max-w-full">
                {item.shortName}
              </span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}