"use client";

import { useEffect, useMemo, useState } from "react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
  Cell,
} from "recharts";
import { formatRupiah } from "@/lib/utils";

export interface DashboardTxItem {
  id: string;
  amount: number;
  type: "income" | "expense";
  transaction_date: string;
  category_name: string;
}

interface DashboardAnalyticsProps {
  transactions: DashboardTxItem[];
  safeDailyLimit: number;
  todayWib: string;
  currentMonthPrefix: string;
}

interface ChartThemeTokens {
  primary: string;
  secondary: string;
  accent: string;
  grid: string;
  textMuted: string;
  surface: string;
  border: string;
  textPrimary: string;
}

const DEFAULT_TOKENS: ChartThemeTokens = {
  primary: "#0F5E4D",
  secondary: "#1E3A5F",
  accent: "#B84A14",
  grid: "#DCD7CE",
  textMuted: "#5C6562",
  surface: "#FFFFFF",
  border: "#DCD7CE",
  textPrimary: "#141918",
};

const DAY_LABELS = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"];

function readCssTokens(): ChartThemeTokens {
  if (typeof window === "undefined") return DEFAULT_TOKENS;
  const styles = getComputedStyle(document.documentElement);
  const pick = (name: string, fallback: string) =>
    styles.getPropertyValue(name).trim() || fallback;

  return {
    primary: pick("--color-primary", DEFAULT_TOKENS.primary),
    secondary: pick("--color-secondary", DEFAULT_TOKENS.secondary),
    accent: pick("--color-accent", DEFAULT_TOKENS.accent),
    grid: pick("--border-subtle", DEFAULT_TOKENS.grid),
    textMuted: pick("--text-muted", DEFAULT_TOKENS.textMuted),
    surface: pick("--bg-surface", DEFAULT_TOKENS.surface),
    border: pick("--border-subtle", DEFAULT_TOKENS.border),
    textPrimary: pick("--text-primary", DEFAULT_TOKENS.textPrimary),
  };
}

function formatAxisCompact(val: number): string {
  const abs = Math.abs(val);
  if (abs >= 1_000_000) return `${(val / 1_000_000).toFixed(1)}jt`;
  if (abs >= 1_000) return `${Math.round(val / 1_000)}rb`;
  return String(val);
}

function addUtcDays(isoDate: string, offset: number): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + offset));
  return dt.toISOString().slice(0, 10);
}

export default function DashboardAnalytics({
  transactions,
  safeDailyLimit,
  todayWib,
  currentMonthPrefix,
}: DashboardAnalyticsProps) {
  const [tokens, setTokens] = useState<ChartThemeTokens>(DEFAULT_TOKENS);
  const [showDailyTable, setShowDailyTable] = useState(false);
  const [showCategoryTable, setShowCategoryTable] = useState(false);

  useEffect(() => {
    const sync = () => setTokens(readCssTokens());
    sync();

    const observer = new MutationObserver(sync);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });
    return () => observer.disconnect();
  }, []);

  const sevenDayData = useMemo(() => {
    const totalsByDate = new Map<string, number>();

    for (const tx of transactions) {
      if (tx.type !== "expense" || !tx.transaction_date) continue;
      const key = tx.transaction_date.slice(0, 10);
      totalsByDate.set(key, (totalsByDate.get(key) || 0) + Number(tx.amount));
    }

    return Array.from({ length: 7 }, (_, i) => {
      const iso = addUtcDays(todayWib, i - 6);
      const [y, m, d] = iso.split("-").map(Number);
      const weekday = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
      const amount = totalsByDate.get(iso) || 0;
      const isOver = safeDailyLimit > 0 && amount > safeDailyLimit;

      return {
        iso,
        label: `${DAY_LABELS[weekday]} ${d}`,
        pengeluaran: amount,
        isOver,
      };
    });
  }, [transactions, todayWib, safeDailyLimit]);

  const rankedCategories = useMemo(() => {
    const map = new Map<string, number>();
    let total = 0;

    for (const tx of transactions) {
      if (
        tx.type !== "expense" ||
        !tx.transaction_date?.startsWith(currentMonthPrefix)
      ) {
        continue;
      }
      const amt = Number(tx.amount) || 0;
      const name = tx.category_name || "Lainnya";
      map.set(name, (map.get(name) || 0) + amt);
      total += amt;
    }

    return Array.from(map.entries())
      .map(([name, amount]) => ({
        name,
        amount,
        share: total > 0 ? Math.round((amount / total) * 100) : 0,
      }))
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 6);
  }, [transactions, currentMonthPrefix]);

  const maxCategoryAmount = rankedCategories[0]?.amount || 0;
  const hasSevenDayExpense = sevenDayData.some((d) => d.pengeluaran > 0);

  return (
    <section
      aria-label="Analitik Pengeluaran"
      className="grid grid-cols-1 lg:grid-cols-2 gap-6"
    >
      {/* Grafik 1: Trend Harian 7 Hari vs Batas Aman */}
      <div className="surface-panel p-6 flex flex-col gap-4">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold leading-snug text-[var(--text-primary)]">
              Apakah pengeluaran 7 hari terakhir melebihi batas aman?
            </h2>
            <p className="text-sm text-[var(--text-secondary)] mt-1">
              Garis putus-putus menandai batas aman harian{" "}
              <span className="font-num font-semibold text-[var(--text-primary)]">
                {formatRupiah(safeDailyLimit)}
              </span>
              .
            </p>
          </div>
          <button
            type="button"
            aria-expanded={showDailyTable}
            onClick={() => setShowDailyTable((prev) => !prev)}
            className="theme-transition inline-flex items-center justify-center min-h-[44px] px-3.5 rounded-[10px] border border-[var(--border-interactive)] text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-subtle)] shrink-0"
          >
            {showDailyTable ? "Tutup Tabel" : "Lihat Tabel Data"}
          </button>
        </div>

        {!hasSevenDayExpense ? (
          <div className="min-h-[220px] flex items-center justify-center rounded-[10px] bg-[var(--bg-surface-subtle)] p-6 text-center text-sm text-[var(--text-secondary)]">
            Belum ada pengeluaran dalam 7 hari terakhir. Grafik akan terisi
            otomatis setelah transaksi pertama dicatat.
          </div>
        ) : (
          <div className="h-[240px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={sevenDayData}
                margin={{ top: 12, right: 12, left: 0, bottom: 0 }}
              >
                <CartesianGrid
                  strokeDasharray="3 3"
                  stroke={tokens.grid}
                  vertical={false}
                />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 12, fill: tokens.textMuted }}
                  axisLine={{ stroke: tokens.grid }}
                  tickLine={false}
                />
                <YAxis
                  tickFormatter={formatAxisCompact}
                  tick={{ fontSize: 12, fill: tokens.textMuted }}
                  axisLine={false}
                  tickLine={false}
                  width={54}
                />
                <Tooltip
                  formatter={(value) => [
                    formatRupiah(Number(value ?? 0)),
                    "Pengeluaran",
                  ]}
                  contentStyle={{
                    backgroundColor: tokens.surface,
                    borderColor: tokens.border,
                    borderRadius: "10px",
                    color: tokens.textPrimary,
                    fontSize: "13px",
                  }}
                />
                {safeDailyLimit > 0 && (
                  <ReferenceLine
                    y={safeDailyLimit}
                    stroke={tokens.secondary}
                    strokeDasharray="4 4"
                    strokeWidth={1.75}
                  />
                )}
                <Bar
                  dataKey="pengeluaran"
                  name="Pengeluaran"
                  radius={[6, 6, 0, 0]}
                >
                  {sevenDayData.map((entry) => (
                    <Cell
                      key={entry.iso}
                      fill={entry.isOver ? tokens.accent : tokens.primary}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-4 text-xs text-[var(--text-secondary)] pt-1 border-t border-[var(--border-subtle)]">
          <span className="inline-flex items-center gap-2">
            <span
              className="w-3 h-3 rounded-[3px]"
              style={{ backgroundColor: "var(--color-primary)" }}
            />
            Di bawah batas aman
          </span>
          <span className="inline-flex items-center gap-2">
            <span
              className="w-3 h-3 rounded-[3px]"
              style={{ backgroundColor: "var(--color-accent)" }}
            />
            Melewati batas aman
          </span>
        </div>

        {showDailyTable && (
          <div className="overflow-x-auto border border-[var(--border-subtle)] rounded-[10px]">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-[var(--bg-surface-subtle)] border-b border-[var(--border-subtle)] text-[var(--text-secondary)]">
                  <th className="py-2.5 px-3 font-semibold">Hari</th>
                  <th className="py-2.5 px-3 text-right font-semibold">
                    Pengeluaran
                  </th>
                  <th className="py-2.5 px-3 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {sevenDayData.map((row) => (
                  <tr key={row.iso}>
                    <td className="py-2.5 px-3 text-[var(--text-primary)]">
                      {row.label}
                    </td>
                    <td className="py-2.5 px-3 text-right font-num font-medium text-[var(--text-primary)]">
                      {formatRupiah(row.pengeluaran)}
                    </td>
                    <td className="py-2.5 px-3">
                      <span
                        className="text-xs font-semibold"
                        style={{
                          color: row.isOver
                            ? "var(--status-deficit)"
                            : "var(--status-income)",
                        }}
                      >
                        {row.pengeluaran === 0
                          ? "Tidak ada keluar"
                          : row.isOver
                          ? "Melewati batas"
                          : "Aman"}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Grafik 2: Horizontal Ranked Bar Chart Komposisi Pengeluaran */}
      <div className="surface-panel p-6 flex flex-col gap-4">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold leading-snug text-[var(--text-primary)]">
              Pos mana yang menyerap dana terbesar bulan ini?
            </h2>
            <p className="text-sm text-[var(--text-secondary)] mt-1">
              Urutan kategori pengeluaran dari nominal terbesar ke terkecil.
            </p>
          </div>
          <button
            type="button"
            aria-expanded={showCategoryTable}
            onClick={() => setShowCategoryTable((prev) => !prev)}
            className="theme-transition inline-flex items-center justify-center min-h-[44px] px-3.5 rounded-[10px] border border-[var(--border-interactive)] text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-subtle)] shrink-0"
          >
            {showCategoryTable ? "Tutup Tabel" : "Lihat Tabel Data"}
          </button>
        </div>

        {rankedCategories.length === 0 ? (
          <div className="min-h-[220px] flex items-center justify-center rounded-[10px] bg-[var(--bg-surface-subtle)] p-6 text-center text-sm text-[var(--text-secondary)]">
            Belum ada pengeluaran pada bulan berjalan untuk dibandingkan antar
            kategori.
          </div>
        ) : (
          <div className="space-y-4 my-auto">
            {rankedCategories.map((item, index) => {
              const barWidth =
                maxCategoryAmount > 0
                  ? Math.max(4, Math.round((item.amount / maxCategoryAmount) * 100))
                  : 0;
              const barColor =
                index === 0
                  ? "var(--color-accent)"
                  : index === 1
                  ? "var(--color-primary)"
                  : "var(--color-secondary)";

              return (
                <div key={item.name} className="space-y-1.5">
                  <div className="flex items-baseline justify-between gap-3 text-sm">
                    <span className="font-medium text-[var(--text-primary)] truncate">
                      {index + 1}. {item.name}
                    </span>
                    <span className="font-num font-semibold text-[var(--text-primary)] shrink-0">
                      {formatRupiah(item.amount)}{" "}
                      <span className="text-xs font-normal text-[var(--text-muted)]">
                        ({item.share}%)
                      </span>
                    </span>
                  </div>
                  <div className="w-full h-2.5 rounded-[6px] bg-[var(--bg-surface-subtle)] overflow-hidden">
                    <div
                      className="h-full rounded-[6px]"
                      style={{
                        width: `${barWidth}%`,
                        backgroundColor: barColor,
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {showCategoryTable && rankedCategories.length > 0 && (
          <div className="overflow-x-auto border border-[var(--border-subtle)] rounded-[10px] mt-2">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-[var(--bg-surface-subtle)] border-b border-[var(--border-subtle)] text-[var(--text-secondary)]">
                  <th className="py-2.5 px-3 font-semibold">Kategori</th>
                  <th className="py-2.5 px-3 text-right font-semibold">
                    Nominal
                  </th>
                  <th className="py-2.5 px-3 text-right font-semibold">
                    Porsi
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {rankedCategories.map((item) => (
                  <tr key={item.name}>
                    <td className="py-2.5 px-3 text-[var(--text-primary)]">
                      {item.name}
                    </td>
                    <td className="py-2.5 px-3 text-right font-num font-medium text-[var(--text-primary)]">
                      {formatRupiah(item.amount)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-num text-[var(--text-secondary)]">
                      {item.share}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}