import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import TransactionManager from "@/components/transactions/TransactionManager";
import { Account, Category, Transaction } from "@/types";

export const dynamic = "force-dynamic";

export default async function TransactionsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  // Hitung rentang tanggal bulan berjalan berdasarkan WIB (Asia/Jakarta)
  const now = new Date();
  const todayWib = now.toLocaleDateString("en-CA", {
    timeZone: "Asia/Jakarta",
  });
  const year = Number(todayWib.slice(0, 4));
  const month = Number(todayWib.slice(5, 7)); // 1-12
  const lastDayNum = new Date(Date.UTC(year, month, 0)).getUTCDate();

  const firstDayOfMonth = `${year}-${String(month).padStart(2, "0")}-01`;
  const lastDayOfMonth = `${year}-${String(month).padStart(2, "0")}-${String(
    lastDayNum
  ).padStart(2, "0")}`;

  const [txRes, accountsRes, categoriesRes] = await Promise.all([
    supabase
      .from("transactions")
      .select("*, accounts(name), categories(name)")
      .eq("user_id", user.id)
      .gte("transaction_date", firstDayOfMonth)
      .lte("transaction_date", lastDayOfMonth)
      .order("transaction_date", { ascending: false })
      .order("created_at", { ascending: false }),
    supabase
      .from("accounts")
      .select("*")
      .eq("user_id", user.id)
      .order("created_at", { ascending: true }),
    supabase
      .from("categories")
      .select("*")
      .eq("user_id", user.id)
      .order("name", { ascending: true }),
  ]);

  const transactions = (txRes.data || []) as Transaction[];
  const accounts = (accountsRes.data || []) as Account[];
  const categories = (categoriesRes.data || []) as Category[];

  return (
    <TransactionManager
      initialTransactions={transactions}
      accounts={accounts}
      categories={categories}
    />
  );
}