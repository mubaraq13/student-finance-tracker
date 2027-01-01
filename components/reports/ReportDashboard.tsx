"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  AreaChart,
  Area,
  PieChart,
  Pie,
  Cell,
} from "recharts";
import {
  TrendingUp,
  TrendingDown,
  Wallet,
  Landmark,
  CalendarDays,
  Download,
} from "lucide-react";
import { formatRupiah } from "@/lib/utils";
import SavingsWithdrawCard, {
  SavingsSummaryData,
  SavingsWithdrawalItem,
} from "@/components/shared/SavingsWithdrawCard";

export interface ReportTransaction {
  id: string;
  amount: number;
  type: "income" | "expense" | "transfer";
  transaction_date: string;
  category_name: string;
  account_name?: string;
  to_account_name?: string;
  description?: string;
}

export interface MonthlyIsolatedItem {
  month: number;
  modal_awal: number;
  pemasukan: number;
  tarik_sisa: number;
  pengeluaran: number;
  sisa_bulan: number;
}

export interface AccountOption {
  id: string;
  name: string;
  current_balance: number;
}

interface ReportDashboardProps {
  transactions?: ReportTransaction[];
  monthlyRecaps?: MonthlyIsolatedItem[];
  accounts?: AccountOption[];
  availableYears?: number[];
  selectedYear?: number;
  selectedAccountId?: string;
  activeBalance?: number;
  currentMonth?: number;
  currentPeriodLabel?: string;
  savings?: SavingsSummaryData;
  recentWithdrawals?: SavingsWithdrawalItem[];
}

type TrendView = "monthly" | "weekly";

interface TrendChartPoint {
  label: string;
  rentang: string;
  pemasukan: number;
  pengeluaran: number;
  sisaPeriode: number;
  akumulasiSisa: number;
}

interface WeekRange {
  num: number;
  start: number;
  end: number;
}

interface DateExpensePoint {
  day: number;
  label: string;
  fullDate: string;
  pengeluaran: number;
  txCount: number;
  topTxName: string;
  topTxAmount: number;
  isPeak: boolean;
}

const MONTH_NAMES = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "Mei",
  "Jun",
  "Jul",
  "Agu",
  "Sep",
  "Okt",
  "Nov",
  "Des",
];

const MONTH_FULL_NAMES = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
];

const PIE_COLORS = [
  "#123C32",
  "#2F6F5E",
  "#7FA650",
  "#B8D978",
  "#D97706",
  "#991B1B",
  "#4A5450",
];

function formatCompactAxis(val: number): string {
  const sign = val < 0 ? "-" : "";
  const abs = Math.abs(val);
  if (abs >= 1_000_000) return `${sign}${(abs / 1_000_000).toFixed(1)}jt`;
  if (abs >= 1_000) return `${sign}${Math.round(abs / 1_000)}rb`;
  return String(val);
}

function formatTooltipRange(label: unknown, payload: unknown): string {
  const first = Array.isArray(payload) ? payload[0] : undefined;
  const range = (first as { payload?: { rentang?: string } } | undefined)
    ?.payload?.rentang;
  return range || String(label ?? "");
}

function formatDateTooltipLabel(label: unknown, payload: unknown): string {
  const first = Array.isArray(payload) ? payload[0] : undefined;
  const item = (first as { payload?: DateExpensePoint } | undefined)?.payload;
  if (!item) return String(label ?? "");
  if (item.txCount <= 0) return item.fullDate;
  return `${item.fullDate} (${item.txCount} transaksi)`;
}

function parseDateParts(
  dateStr: string
): { year: number; month: number; day: number } | null {
  if (!dateStr) return null;
  const [yStr, mStr, dStr] = dateStr.slice(0, 10).split("-");
  const year = Number(yStr);
  const month = Number(mStr);
  const day = Number(dStr);
  if (!year || !month || !day) return null;
  return { year, month, day };
}

function slugifyFilenamePart(text: string): string {
  return (
    text
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "semua-akun"
  );
}

function escapeCsvCell(value: string | number | null | undefined): string {
  if (typeof value === "number") {
    return Number.isFinite(value) ? String(value) : "0";
  }
  const raw = String(value ?? "");
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

function downloadCsvFile(
  filename: string,
  headers: string[],
  rows: Array<Array<string | number>>
) {
  const csvLines = [
    headers.map(escapeCsvCell).join(","),
    ...rows.map((row) => row.map(escapeCsvCell).join(",")),
  ];
  const blob = new Blob(["\uFEFF" + csvLines.join("\r\n")], {
    type: "text/csv;charset=utf-8;",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export default function ReportDashboard({
  transactions = [],
  monthlyRecaps = [],
  accounts = [],
  availableYears = [2027],
  selectedYear = 2027,
  selectedAccountId = "all",
  activeBalance = 0,
  currentMonth = 1,
  currentPeriodLabel = "Bulan Ini",
  savings = {
    previous_months_surplus: 0,
    withdrawn_this_month: 0,
    available_savings: 0,
  },
  recentWithdrawals = [],
}: ReportDashboardProps) {
  const router = useRouter();
  const safeTransactions = Array.isArray(transactions) ? transactions : [];
  const safeMonthlyRecaps = Array.isArray(monthlyRecaps) ? monthlyRecaps : [];

  const [trendView, setTrendView] = useState<TrendView>("monthly");
  const [selectedMonth, setSelectedMonth] = useState<number>(currentMonth);
  const [selectedWeek, setSelectedWeek] = useState<number | "all">("all");

  const activeAccountLabel =
    selectedAccountId === "all"
      ? "Semua Akun"
      : accounts.find((a) => a.id === selectedAccountId)?.name || "Semua Akun";

  function updateFilters(nextYear: number, nextAccountId: string) {
    const query = new URLSearchParams();
    query.set("year", String(nextYear));
    if (nextAccountId !== "all") {
      query.set("account", nextAccountId);
    }
    router.push(`/reports?${query.toString()}`, { scroll: false });
  }

  const activeTransactions = useMemo(() => {
    if (trendView === "monthly") return safeTransactions;
    return safeTransactions.filter(
      (tx) => parseDateParts(tx.transaction_date)?.month === selectedMonth
    );
  }, [safeTransactions, trendView, selectedMonth]);

  const daysInSelectedMonth = useMemo(() => {
    return new Date(Date.UTC(selectedYear, selectedMonth, 0)).getUTCDate();
  }, [selectedYear, selectedMonth]);

  const weekRanges: WeekRange[] = useMemo(() => {
    const ranges: WeekRange[] = [
      { num: 1, start: 1, end: 7 },
      { num: 2, start: 8, end: 14 },
      { num: 3, start: 15, end: 21 },
      { num: 4, start: 22, end: Math.min(28, daysInSelectedMonth) },
    ];
    if (daysInSelectedMonth > 28) {
      ranges.push({ num: 5, start: 29, end: daysInSelectedMonth });
    }
    return ranges;
  }, [daysInSelectedMonth]);

  const effectiveWeek: number | "all" =
    selectedWeek !== "all" && weekRanges.some((w) => w.num === selectedWeek)
      ? selectedWeek
      : "all";

  const periodLabel =
    trendView === "monthly"
      ? String(selectedYear)
      : `${MONTH_FULL_NAMES[selectedMonth - 1]} ${selectedYear}`;

  const summary = useMemo(() => {
    if (trendView === "monthly" && safeMonthlyRecaps.length > 0) {
      const totalIncome = safeMonthlyRecaps.reduce(
        (sum, r) => sum + r.pemasukan,
        0
      );
      const totalExpense = safeMonthlyRecaps.reduce(
        (sum, r) => sum + r.pengeluaran,
        0
      );
      const net = totalIncome - totalExpense;
      const savingRate =
        totalIncome > 0 ? Math.round((net / totalIncome) * 100) : 0;
      return { totalIncome, totalExpense, net, savingRate };
    }

    let totalIncome = 0;
    let totalExpense = 0;
    for (const tx of activeTransactions) {
      const amt = Number(tx.amount) || 0;
      if (tx.type === "income") totalIncome += amt;
      else if (tx.type === "expense") totalExpense += amt;
    }
    const net = totalIncome - totalExpense;
    const savingRate =
      totalIncome > 0 ? Math.round((net / totalIncome) * 100) : 0;
    return { totalIncome, totalExpense, net, savingRate };
  }, [trendView, safeMonthlyRecaps, activeTransactions]);

  const chartData: TrendChartPoint[] = useMemo(() => {
    if (trendView === "monthly") {
      const byMonth = new Map<number, MonthlyIsolatedItem>();
      safeMonthlyRecaps.forEach((r) => byMonth.set(r.month, r));

      let runningYearSurplus = 0;
      return MONTH_NAMES.map((label, idx) => {
        const monthNum = idx + 1;
        const row = byMonth.get(monthNum);
        const pemasukan = row?.pemasukan ?? 0;
        const pengeluaran = row?.pengeluaran ?? 0;
        const sisaBulan = row?.sisa_bulan ?? 0;
        runningYearSurplus += pemasukan - pengeluaran;

        return {
          label,
          rentang: `${MONTH_FULL_NAMES[idx]} ${selectedYear}`,
          pemasukan,
          pengeluaran,
          sisaPeriode: sisaBulan,
          akumulasiSisa: runningYearSurplus,
        };
      });
    }

    const shortMonth = MONTH_NAMES[selectedMonth - 1];
    let runningMonthSurplus = 0;

    return weekRanges.map((wk) => {
      let pemasukan = 0;
      let pengeluaran = 0;

      for (const tx of activeTransactions) {
        const day = parseDateParts(tx.transaction_date)?.day;
        if (day && day >= wk.start && day <= wk.end) {
          if (tx.type === "income") pemasukan += Number(tx.amount) || 0;
          else if (tx.type === "expense") pengeluaran += Number(tx.amount) || 0;
        }
      }

      const weeklyNet = pemasukan - pengeluaran;
      runningMonthSurplus += weeklyNet;

      return {
        label: `Mgg ${wk.num}`,
        rentang: `Minggu ${wk.num} (${wk.start}–${wk.end} ${shortMonth} ${selectedYear})`,
        pemasukan,
        pengeluaran,
        sisaPeriode: weeklyNet,
        akumulasiSisa: runningMonthSurplus,
      };
    });
  }, [
    trendView,
    safeMonthlyRecaps,
    activeTransactions,
    weekRanges,
    selectedYear,
    selectedMonth,
  ]);

  const dateExpenseSummary = useMemo(() => {
    const shortMonth = MONTH_NAMES[selectedMonth - 1];
    const fullMonth = MONTH_FULL_NAMES[selectedMonth - 1];
    const activeRange =
      effectiveWeek === "all"
        ? null
        : weekRanges.find((w) => w.num === effectiveWeek) || null;

    const startDay = activeRange ? activeRange.start : 1;
    const endDay = activeRange ? activeRange.end : daysInSelectedMonth;

    const totals = new Map<number, number>();
    const counts = new Map<number, number>();
    const topTxMap = new Map<number, { name: string; amount: number }>();

    let totalScopedExpense = 0;

    for (const tx of activeTransactions) {
      if (tx.type !== "expense") continue;
      const parts = parseDateParts(tx.transaction_date);
      if (!parts) continue;
      if (parts.day < startDay || parts.day > endDay) continue;

      const amt = Number(tx.amount) || 0;
      totals.set(parts.day, (totals.get(parts.day) || 0) + amt);
      counts.set(parts.day, (counts.get(parts.day) || 0) + 1);
      totalScopedExpense += amt;

      const prevTop = topTxMap.get(parts.day);
      if (!prevTop || amt > prevTop.amount) {
        topTxMap.set(parts.day, {
          name: tx.description?.trim() || tx.category_name || "Pengeluaran",
          amount: amt,
        });
      }
    }

    let maxAmount = 0;
    for (let d = startDay; d <= endDay; d++) {
      const val = totals.get(d) || 0;
      if (val > maxAmount) maxAmount = val;
    }

    const dates: DateExpensePoint[] = [];
    for (let d = startDay; d <= endDay; d++) {
      const val = totals.get(d) || 0;
      const topTx = topTxMap.get(d);
      dates.push({
        day: d,
        label: activeRange ? `${d} ${shortMonth}` : String(d),
        fullDate: `${d} ${fullMonth} ${selectedYear}`,
        pengeluaran: val,
        txCount: counts.get(d) || 0,
        topTxName: topTx?.name || "",
        topTxAmount: topTx?.amount || 0,
        isPeak: maxAmount > 0 && val === maxAmount,
      });
    }

    const peakDates = maxAmount > 0 ? dates.filter((d) => d.isPeak) : [];
    const peakPercent =
      totalScopedExpense > 0 && maxAmount > 0
        ? Math.round((maxAmount / totalScopedExpense) * 100)
        : 0;

    const scopeLabel = activeRange
      ? `Minggu ${activeRange.num} (${activeRange.start}–${activeRange.end} ${shortMonth} ${selectedYear})`
      : `Semua Tanggal (${fullMonth} ${selectedYear})`;

    return {
      dates,
      maxAmount,
      peakDates,
      peakPercent,
      totalScopedExpense,
      scopeLabel,
    };
  }, [
    activeTransactions,
    weekRanges,
    effectiveWeek,
    daysInSelectedMonth,
    selectedYear,
    selectedMonth,
  ]);

  const categoryBreakdown = useMemo(() => {
    const map: Record<string, number> = {};
    let total = 0;

    for (const tx of activeTransactions) {
      if (tx.type !== "expense") continue;
      const amt = Number(tx.amount) || 0;
      const key = tx.category_name || "Lainnya";
      map[key] = (map[key] || 0) + amt;
      total += amt;
    }

    return Object.entries(map)
      .map(([name, value]) => ({
        name,
        value,
        percentage: total > 0 ? Math.round((value / total) * 100) : 0,
      }))
      .sort((a, b) => b.value - a.value);
  }, [activeTransactions]);

  function handleDownloadTransactionsCsv() {
    const accountSlug = slugifyFilenamePart(activeAccountLabel);
    const periodSlug =
      trendView === "monthly"
        ? String(selectedYear)
        : `${selectedYear}-${String(selectedMonth).padStart(2, "0")}`;

    const headers = [
      "Tanggal",
      "Jenis",
      "Akun Kas",
      "Kategori",
      "Keterangan",
      "Nominal (Rp)",
    ];

    const rows = activeTransactions.map((tx) => {
      const jenisLabel =
        tx.type === "income"
          ? "Pemasukan"
          : tx.type === "transfer"
          ? "Transfer"
          : "Pengeluaran";
      const akunLabel =
        tx.type === "transfer"
          ? `${tx.account_name || "-"} -> ${tx.to_account_name || "Akun Tujuan"}`
          : tx.account_name || "-";

      return [
        tx.transaction_date,
        jenisLabel,
        akunLabel,
        tx.category_name || "Lainnya",
        tx.description || "-",
        Number(tx.amount) || 0,
      ];
    });

    downloadCsvFile(
      `transaksi-${periodSlug}-${accountSlug}.csv`,
      headers,
      rows
    );
  }

  function handleDownloadMonthlyRecapCsv() {
    const accountSlug = slugifyFilenamePart(activeAccountLabel);
    const headers = [
      "Bulan",
      "Saldo Awal Akun Baru (Rp)",
      "Pemasukan (Rp)",
      "Tarik Tabungan Sisa (Rp)",
      "Pengeluaran (Rp)",
      "Sisa Bulan Ini (Rp)",
    ];

    const rows: Array<Array<string | number>> = safeMonthlyRecaps.map((rec) => [
      MONTH_FULL_NAMES[rec.month - 1] || `Bulan ${rec.month}`,
      rec.modal_awal,
      rec.pemasukan,
      rec.tarik_sisa,
      rec.pengeluaran,
      rec.sisa_bulan,
    ]);

    if (safeMonthlyRecaps.length > 0) {
      rows.push([
        `Total Tahun ${selectedYear}`,
        safeMonthlyRecaps.reduce((s, r) => s + r.modal_awal, 0),
        safeMonthlyRecaps.reduce((s, r) => s + r.pemasukan, 0),
        safeMonthlyRecaps.reduce((s, r) => s + r.tarik_sisa, 0),
        safeMonthlyRecaps.reduce((s, r) => s + r.pengeluaran, 0),
        safeMonthlyRecaps.reduce((s, r) => s + r.sisa_bulan, 0),
      ]);
    }

    downloadCsvFile(
      `rekap-bulanan-${selectedYear}-${accountSlug}.csv`,
      headers,
      rows
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-[#DCE1DC] pb-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[#4A5450]">
            Analitik &amp; Rekap Saldo Terpisah per Bulan
          </p>
          <h1 className="text-2xl font-bold text-[#252B28] mt-0.5">
            Dashboard Laporan Keuangan
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Pilih Rentang Tren Grafik"
            className="inline-flex rounded-lg border border-[#DCE1DC] bg-[#EEF1EC] p-0.5"
          >
            <button
              type="button"
              onClick={() => setTrendView("monthly")}
              className={`min-h-[38px] px-3 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                trendView === "monthly"
                  ? "bg-[#123C32] text-white"
                  : "text-[#4A5450] hover:text-[#252B28]"
              }`}
            >
              Bulanan
            </button>
            <button
              type="button"
              onClick={() => setTrendView("weekly")}
              className={`min-h-[38px] px-3 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                trendView === "weekly"
                  ? "bg-[#123C32] text-white"
                  : "text-[#4A5450] hover:text-[#252B28]"
              }`}
            >
              Mingguan
            </button>
          </div>

          {trendView === "weekly" && (
            <select
              aria-label="Pilih Bulan Laporan Mingguan"
              value={selectedMonth}
              onChange={(e) => {
                setSelectedMonth(Number(e.target.value));
                setSelectedWeek("all");
              }}
              className="min-h-[42px] px-3 py-2 text-sm font-semibold bg-white border border-[#DCE1DC] rounded-lg text-[#252B28]"
            >
              {MONTH_FULL_NAMES.map((name, idx) => (
                <option key={name} value={idx + 1}>
                  {name}
                </option>
              ))}
            </select>
          )}

          <select
            aria-label="Pilih Akun Laporan"
            value={selectedAccountId}
            onChange={(e) => updateFilters(selectedYear, e.target.value)}
            className="min-h-[42px] px-3 py-2 text-sm font-semibold bg-white border border-[#DCE1DC] rounded-lg text-[#252B28]"
          >
            <option value="all">Semua Akun</option>
            {accounts.map((acc) => (
              <option key={acc.id} value={acc.id}>
                {acc.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Pilih Tahun Laporan"
            value={selectedYear}
            onChange={(e) =>
              updateFilters(Number(e.target.value), selectedAccountId)
            }
            className="min-h-[42px] px-3 py-2 text-sm font-semibold bg-white border border-[#DCE1DC] rounded-lg text-[#252B28]"
          >
            {availableYears.map((y) => (
              <option key={y} value={y}>
                Tahun {y}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={handleDownloadTransactionsCsv}
            disabled={activeTransactions.length === 0}
            className="min-h-[42px] px-3.5 py-2 text-xs font-semibold bg-[#123C32] hover:bg-[#0D2B24] disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-lg inline-flex items-center gap-2 transition-colors cursor-pointer"
          >
            <Download size={14} className="text-[#B8D978]" />
            <span>CSV Transaksi</span>
          </button>
        </div>
      </div>

      {/* 4 Kartu Ringkasan KPI */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-5 rounded-xl border border-[#DCE1DC]">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#4A5450] uppercase">
              Total Pemasukan ({periodLabel})
            </span>
            <TrendingUp size={18} className="text-[#123C32]" />
          </div>
          <p className="text-xl font-bold text-[#123C32] mt-2 font-num">
            +{formatRupiah(summary.totalIncome)}
          </p>
          <p className="text-[11px] text-[#4A5450] mt-1">
            Cakupan: {activeAccountLabel}
          </p>
        </div>

        <div className="bg-white p-5 rounded-xl border border-[#DCE1DC]">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#4A5450] uppercase">
              Total Pengeluaran ({periodLabel})
            </span>
            <TrendingDown size={18} className="text-[#991B1B]" />
          </div>
          <p className="text-xl font-bold text-[#991B1B] mt-2 font-num">
            -{formatRupiah(summary.totalExpense)}
          </p>
          <p className="text-[11px] text-[#4A5450] mt-1">
            Akumulasi seluruh pos belanja
          </p>
        </div>

        <div className="bg-white p-5 rounded-xl border border-[#DCE1DC]">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#4A5450] uppercase">
              Selisih Arus Kas
            </span>
            <Wallet size={18} className="text-[#123C32]" />
          </div>
          <p
            className={`text-xl font-bold mt-2 font-num ${
              summary.net >= 0 ? "text-[#123C32]" : "text-[#991B1B]"
            }`}
          >
            {summary.net >= 0 ? "+" : ""}
            {formatRupiah(summary.net)}
          </p>
          <p className="text-[11px] text-[#4A5450] mt-1">
            Rasio hemat: <strong>{summary.savingRate}%</strong> dari pemasukan
          </p>
        </div>

        <div className="bg-[#123C32] text-white p-5 rounded-xl border border-[#123C32]">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#B8D978] uppercase">
              Saldo Bulan Ini ({activeAccountLabel})
            </span>
            <Landmark size={18} className="text-[#B8D978]" />
          </div>
          <p className="text-xl font-bold mt-2 font-num">
            {formatRupiah(activeBalance)}
          </p>
          <p className="text-[11px] text-[#E3EDE9] mt-1">
            Terpisah dari Tabungan Sisa bulan lalu
          </p>
        </div>
      </div>

      {/* Panel Tabungan Sisa Bulan Lalu + Tombol Tarik */}
      <SavingsWithdrawCard
        savings={savings}
        accounts={accounts.map((a) => ({ id: a.id, name: a.name }))}
        recentWithdrawals={recentWithdrawals}
        periodLabel={currentPeriodLabel}
      />

      {/* Grafik 1: Bar Chart Arus Kas */}
      <section className="bg-white p-5 rounded-xl border border-[#DCE1DC]">
        <div className="mb-4">
          <h2 className="text-base font-bold text-[#252B28]">
            Grafik Arus Kas {trendView === "monthly" ? "Bulanan" : "Mingguan"} (
            {periodLabel})
          </h2>
          <p className="text-xs text-[#4A5450]">
            {trendView === "monthly"
              ? `Perbandingan total pemasukan dan pengeluaran setiap bulan (${activeAccountLabel}).`
              : `Perbandingan total pemasukan dan pengeluaran per minggu (${activeAccountLabel}).`}
          </p>
        </div>

        <div className="h-[300px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={chartData}
              margin={{ top: 10, right: 12, left: 0, bottom: 0 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="#EEF1EC" />
              <XAxis dataKey="label" tick={{ fontSize: 12, fill: "#4A5450" }} />
              <YAxis
                tickFormatter={formatCompactAxis}
                tick={{ fontSize: 12, fill: "#4A5450" }}
                width={58}
              />
              <Tooltip
                labelFormatter={formatTooltipRange}
                formatter={(value) => formatRupiah(Number(value ?? 0))}
                contentStyle={{
                  borderRadius: "10px",
                  borderColor: "#DCE1DC",
                  fontSize: "12px",
                }}
              />
              <Legend wrapperStyle={{ fontSize: "12px" }} />
              <Bar
                dataKey="pemasukan"
                name="Pemasukan"
                fill="#123C32"
                radius={[6, 6, 0, 0]}
              />
              <Bar
                dataKey="pengeluaran"
                name="Pengeluaran"
                fill="#991B1B"
                radius={[6, 6, 0, 0]}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>

      {/* Analisis per Tanggal Khusus Mode Mingguan */}
      {trendView === "weekly" && (
        <section className="bg-white p-5 rounded-xl border border-[#DCE1DC] space-y-5">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-[#252B28] flex items-center gap-2">
                <CalendarDays size={18} className="text-[#991B1B]" />
                Pengeluaran per Tanggal &amp; Tanggal Transaksi Terbesar
              </h2>
              <p className="text-xs text-[#4A5450] mt-0.5">
                Cakupan: {dateExpenseSummary.scopeLabel} · {activeAccountLabel}
              </p>
            </div>

            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setSelectedWeek("all")}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                  effectiveWeek === "all"
                    ? "bg-[#123C32] text-white border-[#123C32]"
                    : "bg-[#F7F8F5] text-[#4A5450] border-[#DCE1DC] hover:text-[#252B28]"
                }`}
              >
                Semua Minggu
              </button>
              {weekRanges.map((wk) => (
                <button
                  key={wk.num}
                  type="button"
                  onClick={() => setSelectedWeek(wk.num)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                    effectiveWeek === wk.num
                      ? "bg-[#123C32] text-white border-[#123C32]"
                      : "bg-[#F7F8F5] text-[#4A5450] border-[#DCE1DC] hover:text-[#252B28]"
                  }`}
                >
                  Mgg {wk.num}
                </button>
              ))}
            </div>
          </div>

          {dateExpenseSummary.peakDates.length > 0 ? (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-4 rounded-xl bg-[#FCE8E8] border border-[#991B1B]/20">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#991B1B]">
                  {dateExpenseSummary.peakDates.length > 1
                    ? "Tanggal Transaksi Terbesar (Seri)"
                    : "Tanggal Transaksi Terbesar"}
                </p>
                <p className="text-lg font-bold text-[#252B28] mt-0.5">
                  {dateExpenseSummary.peakDates
                    .map((d) => d.fullDate)
                    .join(" & ")}
                </p>
                {dateExpenseSummary.peakDates.length === 1 &&
                  dateExpenseSummary.peakDates[0].topTxName && (
                    <p className="text-xs text-[#4A5450] mt-0.5">
                      Item terbesar:{" "}
                      <strong>
                        {dateExpenseSummary.peakDates[0].topTxName}
                      </strong>{" "}
                      ({formatRupiah(dateExpenseSummary.peakDates[0].topTxAmount)}
                      )
                    </p>
                  )}
              </div>
              <div className="sm:text-right">
                <p className="text-lg font-bold font-num text-[#991B1B]">
                  {formatRupiah(dateExpenseSummary.maxAmount)}
                </p>
                <p className="text-xs text-[#4A5450]">
                  {dateExpenseSummary.peakPercent}% dari total pengeluaran{" "}
                  {effectiveWeek === "all"
                    ? "bulan ini"
                    : `Minggu ${effectiveWeek}`}
                </p>
              </div>
            </div>
          ) : (
            <div className="p-4 rounded-xl bg-[#F7F8F5] border border-[#DCE1DC] text-sm text-[#4A5450]">
              Belum ada catatan pengeluaran pada{" "}
              <strong>{dateExpenseSummary.scopeLabel}</strong>.
            </div>
          )}

          <div className="h-[250px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={dateExpenseSummary.dates}
                margin={{ top: 10, right: 12, left: 0, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#EEF1EC" />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 11, fill: "#4A5450" }}
                  minTickGap={6}
                />
                <YAxis
                  tickFormatter={formatCompactAxis}
                  tick={{ fontSize: 12, fill: "#4A5450" }}
                  width={58}
                />
                <Tooltip
                  labelFormatter={formatDateTooltipLabel}
                  formatter={(value) => formatRupiah(Number(value ?? 0))}
                  contentStyle={{
                    borderRadius: "10px",
                    borderColor: "#DCE1DC",
                    fontSize: "12px",
                  }}
                />
                <Bar
                  dataKey="pengeluaran"
                  name="Pengeluaran"
                  radius={[5, 5, 0, 0]}
                >
                  {dateExpenseSummary.dates.map((entry) => (
                    <Cell
                      key={entry.day}
                      fill={
                        entry.isPeak
                          ? "#991B1B"
                          : entry.pengeluaran > 0
                          ? "#D9A7A7"
                          : "#EEF1EC"
                      }
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      )}

      {/* Grafik 2 & 3: Tren Sisa Uang + Kategori */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white p-5 rounded-xl border border-[#DCE1DC]">
          <div className="mb-4">
            <h2 className="text-base font-bold text-[#252B28]">
              {trendView === "monthly"
                ? `Tren Sisa Uang per Bulan (${periodLabel})`
                : `Tren Selisih Kas Mingguan (${periodLabel})`}
            </h2>
            <p className="text-xs text-[#4A5450]">
              {trendView === "monthly"
                ? "Sisa bersih setiap bulan yang tersimpan ke Tabungan Sisa tanpa mencampuri bulan berikutnya."
                : "Pergerakan selisih kas per minggu pada bulan terpilih."}
            </p>
          </div>

          <div className="h-[280px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={chartData}
                margin={{ top: 10, right: 12, left: 0, bottom: 0 }}
              >
                <defs>
                  <linearGradient id="saldoGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#B8D978" stopOpacity={0.75} />
                    <stop offset="95%" stopColor="#B8D978" stopOpacity={0.05} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#EEF1EC" />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 12, fill: "#4A5450" }}
                />
                <YAxis
                  tickFormatter={formatCompactAxis}
                  tick={{ fontSize: 12, fill: "#4A5450" }}
                  width={58}
                />
                <Tooltip
                  labelFormatter={formatTooltipRange}
                  formatter={(value) => formatRupiah(Number(value ?? 0))}
                  contentStyle={{
                    borderRadius: "10px",
                    borderColor: "#DCE1DC",
                    fontSize: "12px",
                  }}
                />
                <Legend wrapperStyle={{ fontSize: "12px" }} />
                <Area
                  type="monotone"
                  dataKey="sisaPeriode"
                  name={
                    trendView === "monthly"
                      ? "Sisa per Bulan"
                      : "Selisih per Minggu"
                  }
                  stroke="#123C32"
                  strokeWidth={2.5}
                  fill="url(#saldoGrad)"
                />
                <Area
                  type="monotone"
                  dataKey="akumulasiSisa"
                  name="Akumulasi Tahun Ini"
                  stroke="#7FA650"
                  strokeWidth={2}
                  fill="none"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="bg-white p-5 rounded-xl border border-[#DCE1DC]">
          <div className="mb-4">
            <h2 className="text-base font-bold text-[#252B28]">
              Komposisi Pengeluaran per Kategori ({periodLabel})
            </h2>
            <p className="text-xs text-[#4A5450]">
              {trendView === "monthly"
                ? "Persentase pos pengeluaran terbesar sepanjang tahun terpilih."
                : "Persentase pos pengeluaran terbesar pada bulan terpilih."}
            </p>
          </div>

          {categoryBreakdown.length === 0 ? (
            <div className="h-[280px] flex items-center justify-center text-sm text-[#4A5450]">
              Belum ada data pengeluaran pada periode {periodLabel}.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
              <div className="h-[240px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={categoryBreakdown}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={55}
                      outerRadius={88}
                      paddingAngle={3}
                    >
                      {categoryBreakdown.map((entry, idx) => (
                        <Cell
                          key={entry.name}
                          fill={PIE_COLORS[idx % PIE_COLORS.length]}
                        />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(value) => formatRupiah(Number(value ?? 0))}
                      contentStyle={{
                        borderRadius: "10px",
                        borderColor: "#DCE1DC",
                        fontSize: "12px",
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>

              <div className="space-y-2.5 max-h-[240px] overflow-y-auto pr-1">
                {categoryBreakdown.map((item, idx) => (
                  <div key={item.name} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="flex items-center gap-2 font-semibold text-[#252B28] truncate">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{
                            backgroundColor:
                              PIE_COLORS[idx % PIE_COLORS.length],
                          }}
                        />
                        {item.name}
                      </span>
                      <span className="font-num text-[#4A5450] shrink-0">
                        {item.percentage}%
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-[#4A5450]">
                      <div className="w-full bg-[#EEF1EC] h-1.5 rounded-full mr-2 overflow-hidden">
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${item.percentage}%`,
                            backgroundColor:
                              PIE_COLORS[idx % PIE_COLORS.length],
                          }}
                        />
                      </div>
                      <span className="font-num font-semibold text-[#252B28] shrink-0">
                        {formatRupiah(item.value)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Tabel Rekap Bulanan Terpisah (Tanpa Carryover) */}
      <section className="bg-white rounded-xl border border-[#DCE1DC] overflow-hidden">
        <div className="p-5 border-b border-[#DCE1DC] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[#252B28]">
              Rekap Bulanan ({selectedYear}) — {activeAccountLabel}
            </h2>
            <p className="text-xs text-[#4A5450]">
              Setiap bulan dihitung terpisah mulai dari Rp0. Sisa bulan lalu
              disimpan ke Tabungan Sisa dan tidak mencampuri bulan berikutnya.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2.5 py-1 text-[11px] font-bold rounded-md bg-[#E3EDE9] text-[#123C32]">
              Terpisah per Bulan
            </span>
            <button
              type="button"
              onClick={handleDownloadMonthlyRecapCsv}
              disabled={safeMonthlyRecaps.length === 0}
              className="min-h-[36px] px-3 py-1.5 text-xs font-semibold bg-[#EEF1EC] hover:bg-[#DCE1DC] disabled:opacity-50 disabled:cursor-not-allowed text-[#123C32] rounded-lg inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Download size={14} />
              <span>Download CSV Rekap</span>
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#EEF1EC] border-b border-[#DCE1DC] text-xs font-bold uppercase text-[#252B28]">
                <th className="py-3 px-4">Bulan</th>
                <th className="py-3 px-4 text-right">Pemasukan</th>
                <th className="py-3 px-4 text-right">Tarik Sisa</th>
                <th className="py-3 px-4 text-right">Pengeluaran</th>
                <th className="py-3 px-4 text-right">Sisa Bulan Ini</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#DCE1DC] text-sm">
              {safeMonthlyRecaps.map((rec) => (
                <tr key={rec.month} className="hover:bg-[#F7F8F5]">
                  <td className="py-3.5 px-4 whitespace-nowrap">
                    <span className="font-bold text-[#252B28]">
                      {MONTH_FULL_NAMES[rec.month - 1]}
                    </span>
                    {rec.modal_awal > 0 && (
                      <span className="block text-[11px] text-[#4A5450]">
                        + Saldo awal akun baru {formatRupiah(rec.modal_awal)}
                      </span>
                    )}
                  </td>
                  <td className="py-3.5 px-4 text-right font-num font-semibold text-[#123C32] whitespace-nowrap">
                    {rec.pemasukan > 0
                      ? `+${formatRupiah(rec.pemasukan)}`
                      : formatRupiah(0)}
                  </td>
                  <td className="py-3.5 px-4 text-right font-num font-semibold text-[#1D4ED8] whitespace-nowrap">
                    {rec.tarik_sisa > 0
                      ? `+${formatRupiah(rec.tarik_sisa)}`
                      : formatRupiah(0)}
                  </td>
                  <td className="py-3.5 px-4 text-right font-num font-semibold text-[#991B1B] whitespace-nowrap">
                    {rec.pengeluaran > 0
                      ? `-${formatRupiah(rec.pengeluaran)}`
                      : formatRupiah(0)}
                  </td>
                  <td
                    className={`py-3.5 px-4 text-right font-num font-bold whitespace-nowrap ${
                      rec.sisa_bulan < 0
                        ? "text-[#991B1B]"
                        : rec.sisa_bulan > 0
                        ? "text-[#123C32]"
                        : "text-[#252B28]"
                    }`}
                  >
                    {formatRupiah(rec.sisa_bulan)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}