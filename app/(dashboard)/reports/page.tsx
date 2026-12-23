import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import ReportDashboard, {
  MonthlyRecapItem,
  ReportTransaction,
} from "@/components/reports/ReportDashboard";

export default async function ReportsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  await supabase.rpc("check_and_run_my_monthly_recap");

  const [txRes, recapsRes, accountsRes] = await Promise.all([
    supabase
      .from("transactions")
      .select("id, amount, type, transaction_date, account_id, categories(name)")
      .eq("user_id", user.id)
      .order("transaction_date", { ascending: true }),
    supabase
      .from("monthly_recaps")
      .select("*")
      .eq("user_id", user.id)
      .order("year", { ascending: false })
      .order("month", { ascending: false }),
    supabase
      .from("accounts")
      .select("id, name, initial_balance")
      .eq("user_id", user.id),
  ]);

  const rawTransactions = txRes.data || [];
  const transactions: ReportTransaction[] = rawTransactions.map((tx: any) => {
    const cat = Array.isArray(tx.categories)
      ? tx.categories[0]
      : tx.categories;
    return {
      id: tx.id,
      amount: Number(tx.amount) || 0,
      type: tx.type,
      transaction_date: tx.transaction_date,
      category_name: cat?.name || "Lainnya",
    };
  });

  const sisaAccount = (accountsRes.data || []).find(
    (a) => a.name === "Akun Sisa"
  );
  let sisaAccountBalance = 0;

  if (sisaAccount) {
    sisaAccountBalance = Number(sisaAccount.initial_balance) || 0;
    for (const tx of rawTransactions as any[]) {
      if (tx.account_id === sisaAccount.id) {
        const amt = Number(tx.amount) || 0;
        sisaAccountBalance += tx.type === "income" ? amt : -amt;
      }
    }
  }

  const recaps: MonthlyRecapItem[] = (recapsRes.data || []).map((r: any) => ({
    id: r.id,
    year: r.year,
    month: r.month,
    period_label: r.period_label,
    total_income: Number(r.total_income) || 0,
    total_expense: Number(r.total_expense) || 0,
    net_cashflow: Number(r.net_cashflow) || 0,
    swept_amount: Number(r.swept_amount) || 0,
    account_snapshots: Array.isArray(r.account_snapshots)
      ? r.account_snapshots
      : [],
    created_at: r.created_at,
  }));

  const currentYear = Number(
    new Date()
      .toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" })
      .slice(0, 4)
  );

  return (
    <ReportDashboard
      transactions={transactions}
      recaps={recaps}
      sisaAccountBalance={sisaAccountBalance}
      currentYear={currentYear}
    />
  );
}