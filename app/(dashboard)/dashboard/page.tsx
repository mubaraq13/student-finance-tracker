import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { formatRupiah, formatDateID } from "@/lib/utils";
import DashboardCharts from "@/components/dashboard/DashboardCharts";
import SavingsWithdrawCard, {
  SavingsSummaryData,
  SavingsWithdrawalItem,
} from "@/components/shared/SavingsWithdrawCard";

interface AccountSummaryRow {
  id: string;
  name: string;
  type: string;
  initial_balance: number;
  total_income: number;
  total_expense: number;
  withdrawn_savings: number;
  current_balance: number;
}

interface MonthlyIsolatedRow {
  month: number;
  modal_awal: number;
  pemasukan: number;
  tarik_sisa: number;
  pengeluaran: number;
  sisa_bulan: number;
}

function getRelationName(rel: unknown, fallback: string): string {
  if (Array.isArray(rel)) {
    return (rel[0] as { name?: string } | undefined)?.name || fallback;
  }
  return (rel as { name?: string } | null | undefined)?.name || fallback;
}

export default async function DashboardPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const now = new Date();
  const todayWib = now.toLocaleDateString("en-CA", {
    timeZone: "Asia/Jakarta",
  });
  const currentYear = Number(todayWib.slice(0, 4));
  const currentMonthNum = Number(todayWib.slice(5, 7));
  const lastDayNum = new Date(
    Date.UTC(currentYear, currentMonthNum, 0)
  ).getUTCDate();
  const firstDayOfMonth = `${currentYear}-${String(currentMonthNum).padStart(
    2,
    "0"
  )}-01`;
  const lastDayOfMonth = `${currentYear}-${String(currentMonthNum).padStart(
    2,
    "0"
  )}-${String(lastDayNum).padStart(2, "0")}`;

  const currentPeriodLabel = now.toLocaleDateString("id-ID", {
    month: "long",
    year: "numeric",
    timeZone: "Asia/Jakarta",
  });

  const [
    accountsRes,
    monthlyRes,
    savingsRes,
    withdrawalsRes,
    yearTxRes,
    recentTxRes,
  ] = await Promise.all([
    supabase.rpc("get_account_balances_summary"),
    supabase.rpc("get_monthly_recap_isolated", {
      p_year: currentYear,
      p_account_id: null,
    }),
    supabase.rpc("get_savings_summary"),
    supabase
      .from("savings_withdrawals")
      .select("id, account_id, amount, withdrawal_date, description, accounts(name)")
      .eq("user_id", user.id)
      .gte("withdrawal_date", firstDayOfMonth)
      .lte("withdrawal_date", lastDayOfMonth)
      .order("withdrawal_date", { ascending: false })
      .order("created_at", { ascending: false }),
    supabase
      .from("transactions")
      .select("*, accounts(name), categories(name)")
      .eq("user_id", user.id)
      .in("type", ["income", "expense"])
      .gte("transaction_date", `${currentYear}-01-01`)
      .lte("transaction_date", `${currentYear}-12-31`)
      .order("transaction_date", { ascending: false }),
    supabase
      .from("transactions")
      .select("*, accounts(name), categories(name)")
      .eq("user_id", user.id)
      .gte("transaction_date", firstDayOfMonth)
      .lte("transaction_date", lastDayOfMonth)
      .order("transaction_date", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(6),
  ]);

  const accounts: AccountSummaryRow[] = (accountsRes.data || []).map(
    (a: any) => ({
      id: a.id,
      name: a.name,
      type: a.type,
      initial_balance: Number(a.initial_balance) || 0,
      total_income: Number(a.total_income) || 0,
      total_expense: Number(a.total_expense) || 0,
      withdrawn_savings: Number(a.withdrawn_savings) || 0,
      current_balance: Number(a.current_balance) || 0,
    })
  );

  const accountNameMap: Record<string, string> = {};
  accounts.forEach((acc) => {
    accountNameMap[acc.id] = acc.name;
  });

  const monthlyRecaps: MonthlyIsolatedRow[] = (monthlyRes.data || []).map(
    (r: any) => ({
      month: Number(r.month),
      modal_awal: Number(r.modal_awal) || 0,
      pemasukan: Number(r.pemasukan) || 0,
      tarik_sisa: Number(r.tarik_sisa) || 0,
      pengeluaran: Number(r.pengeluaran) || 0,
      sisa_bulan: Number(r.sisa_bulan) || 0,
    })
  );

  const currentMonthRow = monthlyRecaps.find(
    (r) => r.month === currentMonthNum
  );

  const totalIncomeThisMonth = currentMonthRow?.pemasukan ?? 0;
  const totalExpenseThisMonth = currentMonthRow?.pengeluaran ?? 0;
  const totalWithdrawnThisMonth = currentMonthRow?.tarik_sisa ?? 0;
  const monthlyNetDiff = totalIncomeThisMonth - totalExpenseThisMonth;

  const totalMonthlyBalance = accounts.reduce(
    (sum, acc) => sum + acc.current_balance,
    0
  );

  const rawSavings = Array.isArray(savingsRes.data)
    ? savingsRes.data[0]
    : savingsRes.data;

  const savings: SavingsSummaryData = {
    previous_months_surplus: Number(rawSavings?.previous_months_surplus) || 0,
    withdrawn_this_month: Number(rawSavings?.withdrawn_this_month) || 0,
    available_savings: Number(rawSavings?.available_savings) || 0,
  };

  const recentWithdrawals: SavingsWithdrawalItem[] = (
    withdrawalsRes.data || []
  ).map((w: any) => ({
    id: w.id,
    account_id: w.account_id,
    account_name:
      getRelationName(w.accounts, "") || accountNameMap[w.account_id] || "Kas",
    amount: Number(w.amount) || 0,
    withdrawal_date: w.withdrawal_date,
    description: w.description || "Penarikan dari Tabungan Sisa",
  }));

  const yearTransactions = yearTxRes.data || [];
  const recentTransactions = recentTxRes.data || [];
  const fetchError =
    accountsRes.error ||
    monthlyRes.error ||
    savingsRes.error ||
    withdrawalsRes.error ||
    yearTxRes.error ||
    recentTxRes.error;

  return (
    <div className="space-y-6">
      {/* Header Halaman */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 border-b border-[#DCE1DC] pb-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[#4A5450]">
            Ringkasan Posisi Kas · {currentPeriodLabel}
          </p>
          <h1 className="text-2xl font-bold text-[#252B28] mt-0.5">
            Dashboard Keuangan
          </h1>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href="/transactions"
            className="inline-flex items-center justify-center min-h-[44px] px-4 py-2 bg-[#123C32] hover:bg-[#0D2B24] text-white text-sm font-semibold rounded-lg transition-colors"
          >
            + Catat Transaksi Baru
          </Link>
        </div>
      </div>

      {fetchError && (
        <div
          role="alert"
          className="p-4 rounded-xl bg-[#FCE8E8] border border-[#991B1B]/30 text-[#991B1B] text-sm font-medium"
        >
          Gagal memuat sebagian data buku kas: {fetchError.message}
        </div>
      )}

      {/* FOCAL POINT: Panel Utama Saldo Bulan Ini + Pemasukan/Pengeluaran */}
      <section
        aria-label="Metrik Utama Keuangan"
        className="grid grid-cols-1 lg:grid-cols-12 gap-4"
      >
        <div className="lg:col-span-6 bg-[#123C32] text-white p-6 rounded-xl border border-[#123C32] flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-[#B8D978]">
              Saldo Kas Bulan Ini ({currentPeriodLabel})
            </span>
            <span className="px-2.5 py-1 rounded-md bg-[#B8D978] text-[#123C32] text-xs font-bold">
              {accounts.length} Akun Kas
            </span>
          </div>

          <div className="my-5">
            <p className="text-3xl sm:text-4xl font-bold tracking-tight font-num">
              {formatRupiah(totalMonthlyBalance)}
            </p>
            <p className="text-xs text-[#E3EDE9] mt-1.5">
              Terpisah dari sisa bulan lalu.
              {totalWithdrawnThisMonth > 0
                ? ` Termasuk penarikan dari Tabungan Sisa sebesar ${formatRupiah(
                    totalWithdrawnThisMonth
                  )}.`
                : " Mulai bersih di tanggal 1 setiap bulannya."}
            </p>
          </div>

          <div className="pt-4 border-t border-white/15 flex items-center justify-between text-xs">
            <span className="text-[#E3EDE9]">Selisih Pemasukan &amp; Pengeluaran:</span>
            <span className="font-bold font-num text-[#B8D978]">
              {monthlyNetDiff >= 0 ? "+" : "-"}
              {formatRupiah(Math.abs(monthlyNetDiff))}
            </span>
          </div>
        </div>

        <div className="lg:col-span-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="bg-white p-5 rounded-xl border border-[#DCE1DC] flex flex-col justify-between">
            <div>
              <span className="inline-block px-2 py-0.5 rounded-md bg-[#E3EDE9] text-[#123C32] text-xs font-semibold">
                Pemasukan Bulan Ini
              </span>
              <p className="text-2xl font-bold text-[#123C32] font-num mt-4">
                +{formatRupiah(totalIncomeThisMonth)}
              </p>
            </div>
            <p className="text-xs text-[#4A5450] mt-4 pt-3 border-t border-[#DCE1DC]">
              Periode berjalan ({currentPeriodLabel})
            </p>
          </div>

          <div className="bg-white p-5 rounded-xl border border-[#DCE1DC] flex flex-col justify-between">
            <div>
              <span className="inline-block px-2 py-0.5 rounded-md bg-[#FCE8E8] text-[#991B1B] text-xs font-semibold">
                Pengeluaran Bulan Ini
              </span>
              <p className="text-2xl font-bold text-[#991B1B] font-num mt-4">
                -{formatRupiah(totalExpenseThisMonth)}
              </p>
            </div>
            <p className="text-xs text-[#4A5450] mt-4 pt-3 border-t border-[#DCE1DC]">
              Periode berjalan ({currentPeriodLabel})
            </p>
          </div>
        </div>
      </section>

      {/* Panel Terpisah: Tabungan Sisa Bulan Lalu + Tombol Tarik */}
      <SavingsWithdrawCard
        savings={savings}
        accounts={accounts.map((a) => ({ id: a.id, name: a.name }))}
        recentWithdrawals={recentWithdrawals}
        periodLabel={currentPeriodLabel}
      />

      {/* Grafik Visualisasi */}
      <DashboardCharts transactions={yearTransactions} />

      {/* Komposisi Bawah: Rincian Saldo per Akun Kas & Mutasi Terakhir */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-5 bg-white rounded-xl border border-[#DCE1DC] p-5">
          <div className="flex items-center justify-between mb-4 pb-3 border-b border-[#DCE1DC]">
            <div>
              <h2 className="text-base font-bold text-[#252B28]">
                Saldo Akun Bulan Ini
              </h2>
              <p className="text-xs text-[#4A5450]">
                Khusus mutasi periode {currentPeriodLabel}
              </p>
            </div>
            <Link
              href="/accounts"
              className="min-h-[44px] inline-flex items-center px-2.5 text-xs font-semibold text-[#123C32] hover:underline"
            >
              Kelola Akun
            </Link>
          </div>

          {accounts.length === 0 ? (
            <div className="py-8 text-center">
              <p className="text-sm text-[#4A5450] mb-3">
                Belum ada akun kas yang terdaftar.
              </p>
              <Link
                href="/accounts"
                className="inline-flex items-center justify-center min-h-[44px] px-4 py-2 bg-[#123C32] text-white text-xs font-semibold rounded-lg"
              >
                Buat Akun Kas Pertama
              </Link>
            </div>
          ) : (
            <div className="divide-y divide-[#DCE1DC]">
              {accounts.map((acc) => (
                <div
                  key={acc.id}
                  className="py-3 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[#252B28] truncate">
                      {acc.name}
                    </p>
                    <p className="text-xs text-[#4A5450] capitalize">
                      {acc.type === "bank"
                        ? "Rekening Bank"
                        : acc.type === "ewallet"
                        ? "E-Wallet"
                        : "Uang Tunai"}
                    </p>
                  </div>
                  <p
                    className={`text-sm font-bold font-num shrink-0 ${
                      acc.current_balance < 0
                        ? "text-[#991B1B]"
                        : "text-[#252B28]"
                    }`}
                  >
                    {formatRupiah(acc.current_balance)}
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="lg:col-span-7 bg-white rounded-xl border border-[#DCE1DC] p-5">
          <div className="flex items-center justify-between mb-4 pb-3 border-b border-[#DCE1DC]">
            <div>
              <h2 className="text-base font-bold text-[#252B28]">
                Mutasi Transaksi Bulan Ini
              </h2>
              <p className="text-xs text-[#4A5450]">
                6 aktivitas pencatatan terakhir ({currentPeriodLabel})
              </p>
            </div>
            <Link
              href="/transactions"
              className="min-h-[44px] inline-flex items-center px-2.5 text-xs font-semibold text-[#123C32] hover:underline"
            >
              Lihat Buku Transaksi
            </Link>
          </div>

          {recentTransactions.length === 0 ? (
            <div className="py-8 text-center">
              <p className="text-sm text-[#4A5450] mb-3">
                Belum ada catatan transaksi pada bulan {currentPeriodLabel}.
              </p>
              <Link
                href="/transactions"
                className="inline-flex items-center justify-center min-h-[44px] px-4 py-2 bg-[#123C32] text-white text-xs font-semibold rounded-lg"
              >
                Catat Transaksi Sekarang
              </Link>
            </div>
          ) : (
            <div className="divide-y divide-[#DCE1DC]">
              {recentTransactions.map((tx) => {
                const isTransfer = tx.type === "transfer";
                const categoryName = isTransfer
                  ? "Transfer Antar Akun"
                  : getRelationName(tx.categories, "Umum");
                const fromAccount =
                  getRelationName(tx.accounts, "") ||
                  accountNameMap[tx.account_id] ||
                  "Kas";
                const accountLabel = isTransfer
                  ? `${fromAccount} → ${
                      (tx.to_account_id && accountNameMap[tx.to_account_id]) ||
                      "Akun Tujuan"
                    }`
                  : fromAccount;
                const amountClass =
                  tx.type === "income"
                    ? "text-[#123C32]"
                    : isTransfer
                    ? "text-[#1D4ED8]"
                    : "text-[#991B1B]";
                const amountPrefix =
                  tx.type === "income" ? "+" : isTransfer ? "⇄ " : "-";

                return (
                  <div
                    key={tx.id}
                    className="py-3 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-[#252B28] truncate">
                        {tx.description || categoryName}
                      </p>
                      <p className="text-xs text-[#4A5450] truncate">
                        {formatDateID(tx.transaction_date)} · {categoryName} ·{" "}
                        {accountLabel}
                      </p>
                    </div>
                    <span
                      className={`text-sm font-bold font-num shrink-0 ${amountClass}`}
                    >
                      {amountPrefix}
                      {formatRupiah(Number(tx.amount))}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}