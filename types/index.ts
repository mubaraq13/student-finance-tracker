export type AccountType = "cash" | "bank" | "ewallet";

export type CategoryType = "income" | "expense";

export type TransactionType = "income" | "expense" | "transfer";

export interface Account {
  id: string;
  user_id?: string;
  name: string;
  type: AccountType;
  initial_balance: number;
  current_balance?: number;
  created_at?: string;
}

export interface Category {
  id: string;
  user_id?: string;
  name: string;
  type: CategoryType;
  icon?: string | null;
  color?: string | null;
  created_at?: string;
}

export interface Transaction {
  id: string;
  user_id?: string;
  account_id: string;
  to_account_id?: string | null;
  category_id?: string | null;
  type: TransactionType;
  amount: number;
  description?: string | null;
  transaction_date: string;
  created_at?: string;
  accounts?: { name: string } | null;
  categories?: { name: string } | null;
}