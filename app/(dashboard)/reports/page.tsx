import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import ReportDashboard, {
  AccountOption,
  MonthlyIsolatedItem,
  ReportTransaction,
} from "@/components/reports/ReportDashboard";
import {
  SavingsSummaryData,
  SavingsWithdrawalItem,
} from "@/components/shared/SavingsWithdrawCard";

interface ReportsPageProps {
  searchParams: Promise<{
    year?: string;
    account?: string;
  }>;
}

function getRelationName(rel: unknown, fallback: string): string {
  if (Array.isArray(rel)) {
    return (rel[0] as { name?: string } | undefined)?.name || fallback;
  }
  return (rel as { name?: string } | null | undefined)?.name || fallback;
}

export default async function ReportsPage({ searchParams }: ReportsPageProps) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const params = await searchParams;

  const now = new Date();
  const todayWib = now.toLocaleDateString("en-CA", {
    timeZone: "Asia/Jakarta",
  });
  const currentYear = Number(todayWib.slice(0, 4));
  const currentMonth = Number(todayWib.slice(5, 7));
  const lastDayNum = new Date(
    Date.UTC(currentYear, currentMonth, 0)
  ).getUTCDate();
  const firstDayOfMonth = `${currentYear}-${String(currentMonth).padStart(
    2,
    "0"
  )}-01`;
  const lastDayOfMonth = `${currentYear}-${String(currentMonth).padStart(
    2,
    "0"
  )}-${String(lastDayNum).padStart(2, "0")}`;
  const currentPeriodLabel = now.toLocaleDateString("id-ID", {
    month: "long",
    year: "numeric",
    timeZone: "Asia/Jakarta",
  });

  const parsedYear = Number(params.year);
  const selectedYear =
    Number.isInteger(parsedYear) && parsedYear >= 2000 && parsedYear <= 2100
      ? parsedYear
      : currentYear;

  const [accountsRes, yearsRes, savingsRes, withdrawalsRes] = await Promise.all(
    [
      supabase.rpc("get_account_balances_summary"),
      supabase.rpc("get_available_transaction_years"),
      supabase.rpc("get_savings_summary"),
      supabase
        .from("savings_withdrawals")
        .select(
          "id, account_id, amount, withdrawal_date, description, accounts(name)"
        )
        .eq("user_id", user.id)
        .gte("withdrawal_date", firstDayOfMonth)
        .lte("withdrawal_date", lastDayOfMonth)
        .order("withdrawal_date", { ascending: false })
        .order("created_at", { ascending: false }),
    ]
  );

  const accounts: AccountOption[] = (accountsRes.data || []).map((a: any) => ({
    id: a.id,
    name: a.name,
    current_balance: Number(a.current_balance) || 0,
  }));

  const accountNameMap: Record<string, string> = {};
  accounts.forEach((a) => {
    accountNameMap[a.id] = a.name;
  });

  const selectedAccountId =
    params.account && accounts.some((a) => a.id === params.account)
      ? params.account
      : "all";

  const yearSet = new Set<number>([currentYear, selectedYear]);
  (yearsRes.data || []).forEach((row: any) => {
    const y = Number(row.year);
    if (y) yearSet.add(y);
  });
  const availableYears = Array.from(yearSet).sort((a, b) => b - a);

  let txQuery = supabase
    .from("transactions")
    .select(
      "id, amount, type, transaction_date, account_id, to_account_id, description, accounts(name), categories(name)"
    )
    .eq("user_id", user.id)
    .gte("transaction_date", `${selectedYear}-01-01`)
    .lte("transaction_date", `${selectedYear}-12-31`)
    .order("transaction_date", { ascending: true });

  if (selectedAccountId !== "all") {
    txQuery = txQuery.or(
      `account_id.eq.${selectedAccountId},to_account_id.eq.${selectedAccountId}`
    );
  }

  const [monthlyRes, txRes] = await Promise.all([
    supabase.rpc("get_monthly_recap_isolated", {
      p_year: selectedYear,
      p_account_id: selectedAccountId === "all" ? null : selectedAccountId,
    }),
    txQuery,
  ]);

  const monthlyRecaps: MonthlyIsolatedItem[] = (monthlyRes.data || []).map(
    (r: any) => ({
      month: Number(r.month),
      modal_awal: Number(r.modal_awal) || 0,
      pemasukan: Number(r.pemasukan) || 0,
      tarik_sisa: Number(r.tarik_sisa) || 0,
      pengeluaran: Number(r.pengeluaran) || 0,
      sisa_bulan: Number(r.sisa_bulan) || 0,
    })
  );

  const transactions: ReportTransaction[] = (txRes.data || []).map((tx: any) => {
    const cat = Array.isArray(tx.categories)
      ? tx.categories[0]
      : tx.categories;
    const acc = Array.isArray(tx.accounts) ? tx.accounts[0] : tx.accounts;
    const txType: "income" | "expense" | "transfer" =
      tx.type === "income"
        ? "income"
        : tx.type === "transfer"
        ? "transfer"
        : "expense";

    return {
      id: tx.id,
      amount: Number(tx.amount) || 0,
      type: txType,
      transaction_date: tx.transaction_date,
      category_name:
        txType === "transfer" ? "Transfer Antar Akun" : cat?.name || "Lainnya",
      account_name: acc?.name || accountNameMap[tx.account_id] || "-",
      to_account_name: tx.to_account_id
        ? accountNameMap[tx.to_account_id] || "Akun Tujuan"
        : undefined,
      description: tx.description || "",
    };
  });

  const activeBalance =
    selectedAccountId === "all"
      ? accounts.reduce((sum, a) => sum + a.current_balance, 0)
      : accounts.find((a) => a.id === selectedAccountId)?.current_balance ?? 0;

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

  return (
    <ReportDashboard
      transactions={transactions}
      monthlyRecaps={monthlyRecaps}
      accounts={accounts}
      availableYears={availableYears}
      selectedYear={selectedYear}
      selectedAccountId={selectedAccountId}
      activeBalance={activeBalance}
      currentMonth={currentMonth}
      currentPeriodLabel={currentPeriodLabel}
      savings={savings}
      recentWithdrawals={recentWithdrawals}
    />
  );
}