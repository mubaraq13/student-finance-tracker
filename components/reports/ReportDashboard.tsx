"use client";

import { useMemo, useState } from "react";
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
  PiggyBank,
  RefreshCw,
  CheckCircle2,
  CalendarDays,
} from "lucide-react";
import { formatRupiah } from "@/lib/utils";
import { triggerMonthlyRecapNow } from "@/app/(dashboard)/reports/actions";

export interface ReportTransaction {
  id: string;
  amount: number;
  type: "income" | "expense";
  transaction_date: string;
  category_name: string;
}

export interface MonthlyRecapItem {
  id: string;
  year: number;
  month: number;
  period_label: string;
  total_income: number;
  total_expense: number;
  net_cashflow: number;
  swept_amount: number;
  account_snapshots: Array<{ account_name: string; swept_amount: number }>;
  created_at: string;
}

interface ReportDashboardProps {
  transactions?: ReportTransaction[];
  recaps?: MonthlyRecapItem[];
  totalRecappedRemaining?: number;
  activeRemainingBalance?: number;
  activeAccountLabel?: string;
  currentYear?: number;
  currentMonth?: number;
}

type TrendView = "monthly" | "weekly";

interface TrendChartPoint {
  label: string;
  rentang: string;
  pemasukan: number;
  pengeluaran: number;
  trenPeriode: number;
  trenAkumulasi: number;
}

interface WeekRange {
  num: number;
  start: number;
  end: number;
}

interface DailyExpensePoint {
  shortName: string;
  fullName: string;
  pengeluaran: number;
  txCount: number;
  tanggal: string;
  isPeak: boolean;
}

interface WeeklyRecapRow {
  num: number;
  rentang: string;
  pemasukan: number;
  pengeluaran: number;
  peakLabel: string;
  peakAmount: number;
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

const DAY_SHORT_NAMES = ["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"];
const DAY_FULL_NAMES = [
  "Senin",
  "Selasa",
  "Rabu",
  "Kamis",
  "Jumat",
  "Sabtu",
  "Minggu",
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

function formatDailyTooltipLabel(label: unknown, payload: unknown): string {
  const first = Array.isArray(payload) ? payload[0] : undefined;
  const item = (first as { payload?: DailyExpensePoint } | undefined)?.payload;
  if (!item) return String(label ?? "");
  const base = item.tanggal
    ? `${item.fullName}, ${item.tanggal}`
    : item.fullName;
  return item.txCount > 0 ? `${base} (${item.txCount} transaksi)` : base;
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

function getDayIndexMonFirst(year: number, month: number, day: number): number {
  const utcDay = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  return (utcDay + 6) % 7;
}

function getDefaultMonthWib(): number {
  return Number(
    new Date()
      .toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" })
      .slice(5, 7)
  );
}

export default function ReportDashboard({
  transactions = [],
  recaps = [],
  totalRecappedRemaining = 0,
  activeRemainingBalance = 0,
  activeAccountLabel = "Akun Utama",
  currentYear = 2026,
  currentMonth,
}: ReportDashboardProps) {
  const safeTransactions = Array.isArray(transactions) ? transactions : [];
  const safeRecaps = Array.isArray(recaps) ? recaps : [];

  const availableYears = useMemo(() => {
    const yearSet = new Set<number>([currentYear]);
    safeTransactions.forEach((tx) => {
      const parts = parseDateParts(tx.transaction_date);
      if (parts) yearSet.add(parts.year);
    });
    safeRecaps.forEach((r) => {
      if (r.year) yearSet.add(r.year);
    });
    return Array.from(yearSet).sort((a, b) => b - a);
  }, [safeTransactions, safeRecaps, currentYear]);

  const [trendView, setTrendView] = useState<TrendView>("monthly");
  const [selectedYear, setSelectedYear] = useState<number>(currentYear);
  const [selectedMonth, setSelectedMonth] = useState<number>(
    () => currentMonth ?? getDefaultMonthWib()
  );
  const [selectedWeek, setSelectedWeek] = useState<number | "all">("all");
  const [isSyncing, setIsSyncing] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const yearTransactions = useMemo(() => {
    return safeTransactions.filter((tx) => {
      const parts = parseDateParts(tx.transaction_date);
      const isSameYear = parts?.year === selectedYear;
      const isSweep = (tx.category_name || "").toLowerCase().includes("sweep");
      return isSameYear && !isSweep;
    });
  }, [safeTransactions, selectedYear]);

  const activeTransactions = useMemo(() => {
    if (trendView === "monthly") return yearTransactions;
    return yearTransactions.filter(
      (tx) => parseDateParts(tx.transaction_date)?.month === selectedMonth
    );
  }, [yearTransactions, trendView, selectedMonth]);

  const yearRecaps = useMemo(() => {
    return safeRecaps
      .filter((r) => r.year === selectedYear)
      .sort((a, b) => a.month - b.month);
  }, [safeRecaps, selectedYear]);

  const weekRanges: WeekRange[] = useMemo(() => {
    const daysInMonth = new Date(
      Date.UTC(selectedYear, selectedMonth, 0)
    ).getUTCDate();
    const ranges: WeekRange[] = [
      { num: 1, start: 1, end: 7 },
      { num: 2, start: 8, end: 14 },
      { num: 3, start: 15, end: 21 },
      { num: 4, start: 22, end: Math.min(28, daysInMonth) },
    ];
    if (daysInMonth > 28) {
      ranges.push({ num: 5, start: 29, end: daysInMonth });
    }
    return ranges;
  }, [selectedYear, selectedMonth]);

  const effectiveWeek: number | "all" =
    selectedWeek !== "all" && weekRanges.some((w) => w.num === selectedWeek)
      ? selectedWeek
      : "all";

  const periodLabel =
    trendView === "monthly"
      ? String(selectedYear)
      : `${MONTH_FULL_NAMES[selectedMonth - 1]} ${selectedYear}`;

  const summary = useMemo(() => {
    let totalIncome = 0;
    let totalExpense = 0;

    for (const tx of activeTransactions) {
      const amt = Number(tx.amount) || 0;
      if (tx.type === "income") totalIncome += amt;
      else totalExpense += amt;
    }

    const net = totalIncome - totalExpense;
    const savingRate =
      totalIncome > 0 ? Math.round((net / totalIncome) * 100) : 0;

    return { totalIncome, totalExpense, net, savingRate };
  }, [activeTransactions]);

  const chartData: TrendChartPoint[] = useMemo(() => {
    if (trendView === "monthly") {
      const recapByMonth = new Map<number, MonthlyRecapItem>();
      yearRecaps.forEach((r) => recapByMonth.set(r.month, r));

      let runningSaved = 0;

      return MONTH_NAMES.map((label, idx) => {
        const monthNum = idx + 1;
        let pemasukan = 0;
        let pengeluaran = 0;

        for (const tx of yearTransactions) {
          const m = parseDateParts(tx.transaction_date)?.month;
          if (m === monthNum) {
            if (tx.type === "income") pemasukan += Number(tx.amount) || 0;
            else pengeluaran += Number(tx.amount) || 0;
          }
        }

        const recap = recapByMonth.get(monthNum);
        const sisaDisapu = recap ? Number(recap.swept_amount) || 0 : 0;
        runningSaved += sisaDisapu;

        return {
          label,
          rentang: `${MONTH_FULL_NAMES[idx]} ${selectedYear}`,
          pemasukan,
          pengeluaran,
          trenPeriode: sisaDisapu,
          trenAkumulasi: runningSaved,
        };
      });
    }

    const shortMonth = MONTH_NAMES[selectedMonth - 1];
    let runningNet = 0;

    return weekRanges.map((wk) => {
      let pemasukan = 0;
      let pengeluaran = 0;

      for (const tx of activeTransactions) {
        const day = parseDateParts(tx.transaction_date)?.day;
        if (day && day >= wk.start && day <= wk.end) {
          if (tx.type === "income") pemasukan += Number(tx.amount) || 0;
          else pengeluaran += Number(tx.amount) || 0;
        }
      }

      const weeklyNet = pemasukan - pengeluaran;
      runningNet += weeklyNet;

      return {
        label: `Mgg ${wk.num}`,
        rentang: `Minggu ${wk.num} (${wk.start}–${wk.end} ${shortMonth} ${selectedYear})`,
        pemasukan,
        pengeluaran,
        trenPeriode: weeklyNet,
        trenAkumulasi: runningNet,
      };
    });
  }, [
    trendView,
    yearTransactions,
    activeTransactions,
    yearRecaps,
    weekRanges,
    selectedYear,
    selectedMonth,
  ]);

  const dailyExpenseSummary = useMemo(() => {
    const shortMonth = MONTH_NAMES[selectedMonth - 1];
    const activeRange =
      effectiveWeek === "all"
        ? null
        : weekRanges.find((w) => w.num === effectiveWeek) || null;

    const totals = Array(7).fill(0) as number[];
    const counts = Array(7).fill(0) as number[];
    const tanggalMap = Array(7).fill("") as string[];

    if (activeRange) {
      for (let d = activeRange.start; d <= activeRange.end; d++) {
        const idx = getDayIndexMonFirst(selectedYear, selectedMonth, d);
        tanggalMap[idx] = `${d} ${shortMonth} ${selectedYear}`;
      }
    }

    let totalScopedExpense = 0;

    for (const tx of activeTransactions) {
      if (tx.type !== "expense") continue;
      const parts = parseDateParts(tx.transaction_date);
      if (!parts) continue;
      if (
        activeRange &&
        (parts.day < activeRange.start || parts.day > activeRange.end)
      ) {
        continue;
      }

      const dayIdx = getDayIndexMonFirst(parts.year, parts.month, parts.day);
      const amt = Number(tx.amount) || 0;
      totals[dayIdx] += amt;
      counts[dayIdx] += 1;
      totalScopedExpense += amt;
    }

    const maxAmount = Math.max(...totals);

    const days: DailyExpensePoint[] = DAY_FULL_NAMES.map((fullName, idx) => ({
      shortName: DAY_SHORT_NAMES[idx],
      fullName,
      pengeluaran: totals[idx],
      txCount: counts[idx],
      tanggal: tanggalMap[idx],
      isPeak: maxAmount > 0 && totals[idx] === maxAmount,
    }));

    const peakDays = maxAmount > 0 ? days.filter((d) => d.isPeak) : [];
    const peakPercent =
      totalScopedExpense > 0 && maxAmount > 0
        ? Math.round((maxAmount / totalScopedExpense) * 100)
        : 0;

    const scopeLabel = activeRange
      ? `Minggu ${activeRange.num} (${activeRange.start}–${activeRange.end} ${shortMonth} ${selectedYear})`
      : `Semua Minggu (${MONTH_FULL_NAMES[selectedMonth - 1]} ${selectedYear})`;

    return {
      days,
      maxAmount,
      peakDays,
      peakPercent,
      totalScopedExpense,
      scopeLabel,
    };
  }, [
    activeTransactions,
    weekRanges,
    effectiveWeek,
    selectedYear,
    selectedMonth,
  ]);

  const weeklyRecapRows: WeeklyRecapRow[] = useMemo(() => {
    const shortMonth = MONTH_NAMES[selectedMonth - 1];

    return weekRanges.map((wk) => {
      let pemasukan = 0;
      let pengeluaran = 0;
      const expenseByDay = new Map<number, number>();

      for (const tx of activeTransactions) {
        const parts = parseDateParts(tx.transaction_date);
        if (!parts || parts.day < wk.start || parts.day > wk.end) continue;

        const amt = Number(tx.amount) || 0;
        if (tx.type === "income") {
          pemasukan += amt;
        } else {
          pengeluaran += amt;
          expenseByDay.set(
            parts.day,
            (expenseByDay.get(parts.day) || 0) + amt
          );
        }
      }

      let peakAmount = 0;
      let peakDates: number[] = [];

      expenseByDay.forEach((val, dayNum) => {
        if (val > peakAmount) {
          peakAmount = val;
          peakDates = [dayNum];
        } else if (val === peakAmount && val > 0) {
          peakDates.push(dayNum);
        }
      });

      const peakLabel =
        peakAmount > 0
          ? peakDates
              .sort((a, b) => a - b)
              .map((d) => {
                const dayIdx = getDayIndexMonFirst(
                  selectedYear,
                  selectedMonth,
                  d
                );
                return `${DAY_FULL_NAMES[dayIdx]} (${d} ${shortMonth})`;
              })
              .join(" & ")
          : "Belum ada pengeluaran";

      return {
        num: wk.num,
        rentang: `${wk.start}–${wk.end} ${shortMonth}`,
        pemasukan,
        pengeluaran,
        peakLabel,
        peakAmount,
      };
    });
  }, [activeTransactions, weekRanges, selectedYear, selectedMonth]);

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

  async function handleTriggerRecap(mode: "previous" | "current") {
    if (
      mode === "current" &&
      !confirm(
        "Tutup buku bulan berjalan sekarang? Saldo akun akan direset ke Rp0 dan sisa uangnya langsung dicatat ke Rekapan Bulanan."
      )
    ) {
      return;
    }

    setIsSyncing(true);
    setFeedback(null);

    try {
      const res = await triggerMonthlyRecapNow(mode);
      if (res?.error) {
        setFeedback({ type: "error", text: res.error });
      } else if (res?.message) {
        setFeedback({ type: "success", text: res.message });
      }
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : "Gagal menjalankan tutup buku.";
      setFeedback({ type: "error", text: msg });
    } finally {
      setIsSyncing(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-[#DCE1DC] pb-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[#4A5450]">
            Analitik & Tutup Buku Bulanan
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
            aria-label="Pilih Tahun Laporan"
            value={selectedYear}
            onChange={(e) => setSelectedYear(Number(e.target.value))}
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
            disabled={isSyncing}
            onClick={() => handleTriggerRecap("previous")}
            className="min-h-[42px] px-3.5 py-2 text-xs font-semibold bg-[#EEF1EC] hover:bg-[#DCE1DC] text-[#123C32] rounded-lg inline-flex items-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
          >
            <RefreshCw size={14} className={isSyncing ? "animate-spin" : ""} />
            <span>Cek Rekap Bulan Lalu</span>
          </button>

          <button
            type="button"
            disabled={isSyncing}
            onClick={() => handleTriggerRecap("current")}
            className="min-h-[42px] px-3.5 py-2 text-xs font-semibold bg-[#123C32] hover:bg-[#0D2B24] text-white rounded-lg inline-flex items-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
          >
            <CheckCircle2 size={14} className="text-[#B8D978]" />
            <span>Tutup Buku Bulan Ini</span>
          </button>
        </div>
      </div>

      {feedback && (
        <div
          role="status"
          className={`p-3.5 rounded-xl text-sm border font-medium ${
            feedback.type === "error"
              ? "bg-[#FCE8E8] text-[#991B1B] border-[#991B1B]/30"
              : "bg-[#E3EDE9] text-[#123C32] border-[#123C32]/25"
          }`}
        >
          {feedback.text}
        </div>
      )}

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
            Di luar mutasi internal tutup buku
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
              Sisa Uang Rekapan
            </span>
            <PiggyBank size={18} className="text-[#B8D978]" />
          </div>
          <p className="text-xl font-bold mt-2 font-num">
            {formatRupiah(totalRecappedRemaining)}
          </p>
          <p className="text-[11px] text-[#E3EDE9] mt-1">
            Sisa aktif {activeAccountLabel}:{" "}
            <strong className="font-num text-white">
              {formatRupiah(activeRemainingBalance)}
            </strong>
          </p>
        </div>
      </div>

      <section className="bg-white p-5 rounded-xl border border-[#DCE1DC]">
        <div className="mb-4">
          <h2 className="text-base font-bold text-[#252B28]">
            Grafik Arus Kas {trendView === "monthly" ? "Bulanan" : "Mingguan"} (
            {periodLabel})
          </h2>
          <p className="text-xs text-[#4A5450]">
            {trendView === "monthly"
              ? "Perbandingan total pemasukan dan pengeluaran riil setiap bulan."
              : "Perbandingan total pemasukan dan pengeluaran riil per minggu pada bulan terpilih."}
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

      {trendView === "weekly" && (
        <section className="bg-white p-5 rounded-xl border border-[#DCE1DC] space-y-5">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-[#252B28] flex items-center gap-2">
                <CalendarDays size={18} className="text-[#991B1B]" />
                Pengeluaran per Hari & Hari Paling Banyak Keluar
              </h2>
              <p className="text-xs text-[#4A5450] mt-0.5">
                Cakupan: {dailyExpenseSummary.scopeLabel}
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

          {dailyExpenseSummary.peakDays.length > 0 ? (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-4 rounded-xl bg-[#FCE8E8] border border-[#991B1B]/20">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#991B1B]">
                  {dailyExpenseSummary.peakDays.length > 1
                    ? "Hari Paling Banyak Keluar (Seri)"
                    : "Hari Paling Banyak Keluar"}
                </p>
                <p className="text-lg font-bold text-[#252B28] mt-0.5">
                  {dailyExpenseSummary.peakDays
                    .map((d) =>
                      d.tanggal ? `${d.fullName} (${d.tanggal})` : d.fullName
                    )
                    .join(" & ")}
                </p>
              </div>
              <div className="sm:text-right">
                <p className="text-lg font-bold font-num text-[#991B1B]">
                  {formatRupiah(dailyExpenseSummary.maxAmount)}
                </p>
                <p className="text-xs text-[#4A5450]">
                  {dailyExpenseSummary.peakPercent}% dari total pengeluaran{" "}
                  {effectiveWeek === "all"
                    ? "bulan ini"
                    : `Minggu ${effectiveWeek}`}
                </p>
              </div>
            </div>
          ) : (
            <div className="p-4 rounded-xl bg-[#F7F8F5] border border-[#DCE1DC] text-sm text-[#4A5450]">
              Belum ada catatan pengeluaran pada{" "}
              <strong>{dailyExpenseSummary.scopeLabel}</strong>.
            </div>
          )}

          <div className="h-[250px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={dailyExpenseSummary.days}
                margin={{ top: 10, right: 12, left: 0, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#EEF1EC" />
                <XAxis
                  dataKey="shortName"
                  tick={{ fontSize: 12, fill: "#4A5450" }}
                />
                <YAxis
                  tickFormatter={formatCompactAxis}
                  tick={{ fontSize: 12, fill: "#4A5450" }}
                  width={58}
                />
                <Tooltip
                  labelFormatter={formatDailyTooltipLabel}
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
                  radius={[6, 6, 0, 0]}
                >
                  {dailyExpenseSummary.days.map((entry) => (
                    <Cell
                      key={entry.shortName}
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

          <div className="border border-[#DCE1DC] rounded-xl overflow-hidden">
            <div className="px-4 py-2.5 bg-[#EEF1EC] border-b border-[#DCE1DC] flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#252B28]">
                Ringkasan Hari Terboros per Minggu ({periodLabel})
              </h3>
              <span className="text-[11px] text-[#4A5450]">
                Klik baris untuk melihat grafik harinya
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#DCE1DC] text-[11px] font-bold uppercase text-[#4A5450] bg-[#F7F8F5]">
                    <th className="py-2.5 px-4">Minggu</th>
                    <th className="py-2.5 px-4 text-right">Pemasukan</th>
                    <th className="py-2.5 px-4 text-right">Pengeluaran</th>
                    <th className="py-2.5 px-4">Hari Paling Banyak Keluar</th>
                    <th className="py-2.5 px-4 text-right">Nominal Hari Itu</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DCE1DC] text-sm">
                  {weeklyRecapRows.map((row) => {
                    const isSelected = effectiveWeek === row.num;
                    return (
                      <tr
                        key={row.num}
                        onClick={() => setSelectedWeek(row.num)}
                        className={`cursor-pointer transition-colors ${
                          isSelected ? "bg-[#E3EDE9]/70" : "hover:bg-[#F7F8F5]"
                        }`}
                      >
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span className="font-bold text-[#252B28]">
                            Mgg {row.num}
                          </span>
                          <span className="text-xs text-[#4A5450] ml-2">
                            ({row.rentang})
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right font-num font-semibold text-[#123C32] whitespace-nowrap">
                          +{formatRupiah(row.pemasukan)}
                        </td>
                        <td className="py-3 px-4 text-right font-num font-semibold text-[#991B1B] whitespace-nowrap">
                          -{formatRupiah(row.pengeluaran)}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          {row.peakAmount > 0 ? (
                            <span className="px-2 py-0.5 rounded-md bg-[#FCE8E8] text-[#991B1B] text-xs font-semibold">
                              {row.peakLabel}
                            </span>
                          ) : (
                            <span className="text-xs text-[#4A5450]">
                              {row.peakLabel}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right font-num font-bold text-[#991B1B] whitespace-nowrap">
                          {row.peakAmount > 0
                            ? formatRupiah(row.peakAmount)
                            : "-"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white p-5 rounded-xl border border-[#DCE1DC]">
          <div className="mb-4">
            <h2 className="text-base font-bold text-[#252B28]">
              {trendView === "monthly"
                ? `Tren Sisa Uang Rekapan Bulanan (${periodLabel})`
                : `Tren Selisih Arus Kas Mingguan (${periodLabel})`}
            </h2>
            <p className="text-xs text-[#4A5450]">
              {trendView === "monthly"
                ? "Akumulasi sisa saldo dari akun utama yang tercatat otomatis setiap tutup buku."
                : "Pergerakan selisih pemasukan dikurangi pengeluaran tiap minggu beserta kumulatifnya."}
            </p>
          </div>

          <div className="h-[280px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={chartData}
                margin={{ top: 10, right: 12, left: 0, bottom: 0 }}
              >
                <defs>
                  <linearGradient id="rekapanGrad" x1="0" y1="0" x2="0" y2="1">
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
                  dataKey="trenAkumulasi"
                  name={
                    trendView === "monthly"
                      ? "Akumulasi Sisa"
                      : "Selisih Kumulatif"
                  }
                  stroke="#123C32"
                  strokeWidth={2.5}
                  fill="url(#rekapanGrad)"
                />
                <Area
                  type="monotone"
                  dataKey="trenPeriode"
                  name={
                    trendView === "monthly"
                      ? "Sisa Masuk per Bulan"
                      : "Selisih per Minggu"
                  }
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

      <section className="bg-white rounded-xl border border-[#DCE1DC] overflow-hidden">
        <div className="p-5 border-b border-[#DCE1DC] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-[#252B28]">
              Arsip Rekapan Tutup Buku ({selectedYear})
            </h2>
            <p className="text-xs text-[#4A5450]">
              Catatan resmi setiap pergantian bulan saat saldo direset ke Rp0
              dan sisa uang langsung masuk ke rekapan.
            </p>
          </div>
          <span className="self-start sm:self-auto px-2.5 py-1 text-[11px] font-bold rounded-md bg-[#E3EDE9] text-[#123C32]">
            {yearRecaps.length} Bulan Terekap
          </span>
        </div>

        {yearRecaps.length === 0 ? (
          <div className="p-8 text-center text-sm text-[#4A5450]">
            Belum ada arsip tutup buku untuk tahun {selectedYear}. Arsip akan
            terbentuk otomatis setiap tanggal 1 bulan baru, atau klik{" "}
            <strong>Tutup Buku Bulan Ini</strong> untuk uji coba.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#EEF1EC] border-b border-[#DCE1DC] text-xs font-bold uppercase text-[#252B28]">
                  <th className="py-3 px-4">Periode</th>
                  <th className="py-3 px-4 text-right">Pemasukan</th>
                  <th className="py-3 px-4 text-right">Pengeluaran</th>
                  <th className="py-3 px-4 text-right">Sisa Masuk Rekapan</th>
                  <th className="py-3 px-4">Rincian Akun Direset</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DCE1DC] text-sm">
                {yearRecaps.map((rec) => (
                  <tr key={rec.id} className="hover:bg-[#F7F8F5]">
                    <td className="py-3.5 px-4 font-bold text-[#252B28] whitespace-nowrap">
                      {MONTH_NAMES[rec.month - 1]} {rec.year}
                    </td>
                    <td className="py-3.5 px-4 text-right font-num font-semibold text-[#123C32] whitespace-nowrap">
                      +{formatRupiah(Number(rec.total_income))}
                    </td>
                    <td className="py-3.5 px-4 text-right font-num font-semibold text-[#991B1B] whitespace-nowrap">
                      -{formatRupiah(Number(rec.total_expense))}
                    </td>
                    <td className="py-3.5 px-4 text-right font-num font-bold text-[#123C32] whitespace-nowrap">
                      {formatRupiah(Number(rec.swept_amount))}
                    </td>
                    <td className="py-3.5 px-4 text-xs text-[#4A5450]">
                      {Array.isArray(rec.account_snapshots) &&
                      rec.account_snapshots.length > 0 ? (
                        <div className="flex flex-wrap gap-1.5">
                          {rec.account_snapshots.map((snap, idx) => (
                            <span
                              key={idx}
                              className="px-2 py-0.5 rounded bg-[#EEF1EC] text-[#252B28] font-medium"
                            >
                              {snap.account_name}:{" "}
                              {formatRupiah(Number(snap.swept_amount))}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <span>Saldo akun Rp0</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}