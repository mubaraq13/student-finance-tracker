import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import AccountManager from "@/components/accounts/AccountManager";

// Force dinamis agar data selalu baru ketika dimuat
export const dynamic = "force-dynamic";

interface AccountSummaryRow {
  id: string;
  initial_balance: number;
  total_income: number;
  total_expense: number;
  current_balance: number;
}

export default async function AccountsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  // Ambil metadata akun & hasil hitung SUM saldo dari database secara paralel
  const [accountsRes, summaryRes] = await Promise.all([
    supabase
      .from("accounts")
      .select("*")
      .eq("user_id", user.id)
      .order("created_at", { ascending: true }),
    supabase.rpc("get_account_balances_summary"),
  ]);

  const fetchError = accountsRes.error || summaryRes.error;
  if (fetchError) {
    return (
      <div className="p-4 bg-[#FCE8E8] border border-[#991B1B]/30 rounded-xl text-[#991B1B] text-sm">
        <p className="font-bold">Gagal memuat daftar akun kas.</p>
        <p className="mt-1">{fetchError.message}</p>
      </div>
    );
  }

  const summaryMap = new Map<string, AccountSummaryRow>();
  for (const row of (summaryRes.data || []) as AccountSummaryRow[]) {
    summaryMap.set(row.id, {
      id: row.id,
      initial_balance: Number(row.initial_balance) || 0,
      total_income: Number(row.total_income) || 0,
      total_expense: Number(row.total_expense) || 0,
      current_balance: Number(row.current_balance) || 0,
    });
  }

  const accountsWithBalance = (accountsRes.data || []).map((acc) => {
    const initialBalance = Number(acc.initial_balance) || 0;
    const summary = summaryMap.get(acc.id);

    return {
      ...acc,
      initial_balance: initialBalance,
      current_balance: summary ? summary.current_balance : initialBalance,
    };
  });

  return (
    <div>
      <AccountManager accounts={accountsWithBalance} />
    </div>
  );
}