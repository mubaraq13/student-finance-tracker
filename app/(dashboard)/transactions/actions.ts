"use server";

import { createClient } from "@/lib/supabase/server";
import { revalidatePath } from "next/cache";

type TxType = "income" | "expense" | "transfer";

interface TxSnapshot {
  type: TxType;
  amount: number;
  account_id: string;
  to_account_id?: string | null;
}

function isValidTxType(value: string): value is TxType {
  return value === "income" || value === "expense" || value === "transfer";
}

function applyTxDelta(
  deltas: Record<string, number>,
  tx: TxSnapshot,
  sign: 1 | -1
) {
  if (tx.type === "income") {
    deltas[tx.account_id] = (deltas[tx.account_id] || 0) + sign * tx.amount;
  } else if (tx.type === "expense") {
    deltas[tx.account_id] = (deltas[tx.account_id] || 0) - sign * tx.amount;
  } else if (tx.type === "transfer") {
    deltas[tx.account_id] = (deltas[tx.account_id] || 0) - sign * tx.amount;
    if (tx.to_account_id) {
      deltas[tx.to_account_id] =
        (deltas[tx.to_account_id] || 0) + sign * tx.amount;
    }
  }
}

async function getAccountInfo(
  supabase: Awaited<ReturnType<typeof createClient>>,
  accountId: string,
  userId: string,
  refDate?: string
): Promise<{ name: string; balance: number } | null> {
  const [accRes, balRes] = await Promise.all([
    supabase
      .from("accounts")
      .select("name")
      .eq("id", accountId)
      .eq("user_id", userId)
      .single(),
    supabase.rpc("get_account_balance", {
      p_account_id: accountId,
      p_ref_date: refDate ?? null,
    }),
  ]);

  if (accRes.error || !accRes.data || balRes.error || balRes.data === null) {
    return null;
  }

  return {
    name: accRes.data.name,
    balance: Number(balRes.data) || 0,
  };
}

async function validateBalanceDeltas(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
  deltas: Record<string, number>,
  actionLabel: string,
  refDate?: string
): Promise<string | null> {
  for (const [accId, delta] of Object.entries(deltas)) {
    if (delta >= 0) continue;

    const info = await getAccountInfo(supabase, accId, userId, refDate);
    if (!info) {
      return "Akun kas tidak ditemukan atau tidak valid.";
    }

    const projected = info.balance + delta;
    if (projected < 0) {
      return `Gagal ${actionLabel}: saldo bulan ini pada akun "${info.name}" tidak mencukupi (tersisa Rp ${info.balance.toLocaleString(
        "id-ID"
      )}, dibutuhkan Rp ${Math.abs(delta).toLocaleString(
        "id-ID"
      )}). Kamu bisa menarik dana dari Tabungan Sisa di Dashboard terlebih dahulu.`;
    }
  }

  return null;
}

function revalidateFinancePaths() {
  revalidatePath("/transactions");
  revalidatePath("/dashboard");
  revalidatePath("/accounts");
  revalidatePath("/reports");
}

export async function addTransaction(formData: FormData) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return { error: "Silakan login kembali." };
    }

    const rawType = String(formData.get("type") || "");
    if (!isValidTxType(rawType)) {
      return { error: "Jenis transaksi tidak valid." };
    }

    const amount = Number(formData.get("amount"));
    if (!Number.isFinite(amount) || amount <= 0) {
      return { error: "Nominal transaksi harus lebih besar dari Rp 0." };
    }

    const account_id = String(formData.get("account_id") || "").trim();
    const rawToAccountId = String(formData.get("to_account_id") || "").trim();
    const rawCategoryId = String(formData.get("category_id") || "").trim();
    const transaction_date = String(
      formData.get("transaction_date") || ""
    ).trim();
    const description = String(formData.get("description") || "").trim();

    if (!account_id) {
      return { error: "Pilih Akun Kas terlebih dahulu." };
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(transaction_date)) {
      return { error: "Format tanggal transaksi tidak valid." };
    }

    const to_account_id = rawType === "transfer" ? rawToAccountId : null;
    const category_id = rawType === "transfer" ? null : rawCategoryId;

    if (rawType === "transfer") {
      if (!to_account_id) {
        return { error: "Pilih Akun Tujuan untuk transaksi transfer." };
      }
      if (to_account_id === account_id) {
        return { error: "Akun asal dan akun tujuan transfer tidak boleh sama." };
      }

      const [sourceAcc, targetAcc] = await Promise.all([
        getAccountInfo(supabase, account_id, user.id, transaction_date),
        getAccountInfo(supabase, to_account_id, user.id, transaction_date),
      ]);
      if (!sourceAcc || !targetAcc) {
        return { error: "Akun asal atau akun tujuan tidak ditemukan." };
      }
    } else {
      if (!category_id) {
        return { error: "Pilih Kategori terlebih dahulu." };
      }

      const { data: ownedCategory, error: catErr } = await supabase
        .from("categories")
        .select("id")
        .eq("id", category_id)
        .eq("user_id", user.id)
        .eq("type", rawType)
        .single();

      if (catErr || !ownedCategory) {
        const jenisLabel = rawType === "income" ? "Pemasukan" : "Pengeluaran";
        return {
          error: `Kategori ${jenisLabel} tidak ditemukan. Buat kategori ${jenisLabel} terlebih dahulu di menu Kategori.`,
        };
      }
    }

    const deltas: Record<string, number> = {};
    applyTxDelta(
      deltas,
      { type: rawType, amount, account_id, to_account_id },
      1
    );

    const balanceError = await validateBalanceDeltas(
      supabase,
      user.id,
      deltas,
      "menyimpan transaksi",
      transaction_date
    );
    if (balanceError) {
      return { error: balanceError };
    }

    const { error } = await supabase.from("transactions").insert({
      user_id: user.id,
      type: rawType,
      amount,
      account_id,
      to_account_id,
      category_id,
      transaction_date,
      description,
    });

    if (error) throw error;

    revalidateFinancePaths();
    return { success: true };
  } catch (error: unknown) {
    const msg =
      error instanceof Error ? error.message : "Gagal menyimpan transaksi.";
    console.error("Error adding transaction:", msg);
    return { error: msg };
  }
}

export async function updateTransaction(formData: FormData) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return { error: "Silakan login kembali." };
    }

    const id = String(formData.get("id") || "").trim();
    const rawType = String(formData.get("type") || "");
    const amount = Number(formData.get("amount"));
    const account_id = String(formData.get("account_id") || "").trim();
    const rawToAccountId = String(formData.get("to_account_id") || "").trim();
    const rawCategoryId = String(formData.get("category_id") || "").trim();
    const transaction_date = String(
      formData.get("transaction_date") || ""
    ).trim();
    const description = String(formData.get("description") || "").trim();

    if (!id) {
      return { error: "ID transaksi tidak ditemukan." };
    }
    if (!isValidTxType(rawType)) {
      return { error: "Jenis transaksi tidak valid." };
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      return { error: "Nominal transaksi harus lebih besar dari Rp 0." };
    }
    if (!account_id) {
      return { error: "Pilih Akun Kas terlebih dahulu." };
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(transaction_date)) {
      return { error: "Format tanggal transaksi tidak valid." };
    }

    const to_account_id = rawType === "transfer" ? rawToAccountId : null;
    const category_id = rawType === "transfer" ? null : rawCategoryId;

    if (rawType === "transfer") {
      if (!to_account_id) {
        return { error: "Pilih Akun Tujuan untuk transaksi transfer." };
      }
      if (to_account_id === account_id) {
        return { error: "Akun asal dan akun tujuan transfer tidak boleh sama." };
      }
    } else {
      if (!category_id) {
        return { error: "Pilih Kategori terlebih dahulu." };
      }

      const { data: ownedCategory, error: catErr } = await supabase
        .from("categories")
        .select("id")
        .eq("id", category_id)
        .eq("user_id", user.id)
        .eq("type", rawType)
        .single();

      if (catErr || !ownedCategory) {
        const jenisLabel = rawType === "income" ? "Pemasukan" : "Pengeluaran";
        return {
          error: `Kategori ${jenisLabel} tidak ditemukan. Buat kategori ${jenisLabel} terlebih dahulu di menu Kategori.`,
        };
      }
    }

    const { data: existingTx, error: fetchErr } = await supabase
      .from("transactions")
      .select("id, type, amount, account_id, to_account_id, transaction_date")
      .eq("id", id)
      .eq("user_id", user.id)
      .single();

    if (fetchErr || !existingTx) {
      return { error: "Transaksi yang akan diubah tidak ditemukan." };
    }

    const oldSnapshot: TxSnapshot = {
      type: existingTx.type as TxType,
      amount: Number(existingTx.amount) || 0,
      account_id: existingTx.account_id,
      to_account_id: existingTx.to_account_id,
    };
    const newSnapshot: TxSnapshot = {
      type: rawType,
      amount,
      account_id,
      to_account_id,
    };

    const oldMonthKey = String(existingTx.transaction_date || "").slice(0, 7);
    const newMonthKey = transaction_date.slice(0, 7);

    if (oldMonthKey === newMonthKey) {
      const deltas: Record<string, number> = {};
      applyTxDelta(deltas, oldSnapshot, -1);
      applyTxDelta(deltas, newSnapshot, 1);

      const balanceError = await validateBalanceDeltas(
        supabase,
        user.id,
        deltas,
        "mengubah transaksi",
        transaction_date
      );
      if (balanceError) {
        return { error: balanceError };
      }
    } else {
      const oldMonthDeltas: Record<string, number> = {};
      applyTxDelta(oldMonthDeltas, oldSnapshot, -1);
      const oldMonthError = await validateBalanceDeltas(
        supabase,
        user.id,
        oldMonthDeltas,
        "mengubah transaksi",
        existingTx.transaction_date
      );
      if (oldMonthError) {
        return { error: oldMonthError };
      }

      const newMonthDeltas: Record<string, number> = {};
      applyTxDelta(newMonthDeltas, newSnapshot, 1);
      const newMonthError = await validateBalanceDeltas(
        supabase,
        user.id,
        newMonthDeltas,
        "mengubah transaksi",
        transaction_date
      );
      if (newMonthError) {
        return { error: newMonthError };
      }
    }

    const { error } = await supabase
      .from("transactions")
      .update({
        type: rawType,
        amount,
        account_id,
        to_account_id,
        category_id,
        transaction_date,
        description,
      })
      .eq("id", id)
      .eq("user_id", user.id);

    if (error) throw error;

    revalidateFinancePaths();
    return { success: true };
  } catch (error: unknown) {
    const msg =
      error instanceof Error ? error.message : "Gagal mengubah transaksi.";
    return { error: msg };
  }
}

export async function deleteTransaction(id: string) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return { error: "Silakan login kembali." };
    }

    const { data: existingTx, error: fetchErr } = await supabase
      .from("transactions")
      .select("id, type, amount, account_id, to_account_id, transaction_date")
      .eq("id", id)
      .eq("user_id", user.id)
      .single();

    if (fetchErr || !existingTx) {
      return { error: "Transaksi tidak ditemukan." };
    }

    const deltas: Record<string, number> = {};
    applyTxDelta(
      deltas,
      {
        type: existingTx.type as TxType,
        amount: Number(existingTx.amount) || 0,
        account_id: existingTx.account_id,
        to_account_id: existingTx.to_account_id,
      },
      -1
    );

    const balanceError = await validateBalanceDeltas(
      supabase,
      user.id,
      deltas,
      "menghapus transaksi",
      existingTx.transaction_date
    );
    if (balanceError) {
      return { error: balanceError };
    }

    const { error } = await supabase
      .from("transactions")
      .delete()
      .eq("id", id)
      .eq("user_id", user.id);

    if (error) throw error;

    revalidateFinancePaths();
    return { success: true };
  } catch (error: unknown) {
    const msg =
      error instanceof Error ? error.message : "Gagal menghapus transaksi.";
    return { error: msg };
  }
}