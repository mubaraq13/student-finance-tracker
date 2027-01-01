"use server";

import { createClient } from "@/lib/supabase/server";
import { revalidatePath } from "next/cache";

function getTodayWib(): string {
  return new Date().toLocaleDateString("en-CA", {
    timeZone: "Asia/Jakarta",
  });
}

function revalidateFinancePaths() {
  revalidatePath("/dashboard");
  revalidatePath("/accounts");
  revalidatePath("/transactions");
  revalidatePath("/reports");
}

export async function withdrawFromSavings(formData: FormData) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return { error: "Silakan login kembali." };
    }

    const account_id = String(formData.get("account_id") || "").trim();
    const amount = Number(formData.get("amount"));
    const description = String(formData.get("description") || "").trim();

    if (!account_id) {
      return { error: "Pilih akun kas tujuan penarikan." };
    }

    if (!Number.isFinite(amount) || amount <= 0) {
      return { error: "Nominal penarikan harus lebih besar dari Rp 0." };
    }

    const [accRes, savingsRes] = await Promise.all([
      supabase
        .from("accounts")
        .select("id, name")
        .eq("id", account_id)
        .eq("user_id", user.id)
        .single(),
      supabase.rpc("get_savings_summary"),
    ]);

    if (accRes.error || !accRes.data) {
      return { error: "Akun kas tujuan tidak ditemukan." };
    }

    const summaryRow = Array.isArray(savingsRes.data)
      ? savingsRes.data[0]
      : savingsRes.data;
    const availableSavings = Number(summaryRow?.available_savings) || 0;

    if (availableSavings <= 0) {
      return {
        error: "Tidak ada saldo Tabungan Sisa yang tersedia untuk ditarik.",
      };
    }

    if (amount > availableSavings) {
      return {
        error: `Nominal penarikan melebihi Tabungan Sisa tersedia (maksimal Rp ${availableSavings.toLocaleString(
          "id-ID"
        )}).`,
      };
    }

    const todayWib = getTodayWib();

    const { error } = await supabase.from("savings_withdrawals").insert({
      user_id: user.id,
      account_id,
      amount,
      withdrawal_date: todayWib,
      description: description || "Penarikan dari Tabungan Sisa",
    });

    if (error) throw error;

    revalidateFinancePaths();
    return {
      success: true,
      message: `Berhasil menarik Rp ${amount.toLocaleString(
        "id-ID"
      )} ke akun ${accRes.data.name}.`,
    };
  } catch (err: unknown) {
    const msg =
      err instanceof Error ? err.message : "Gagal menarik dana tabungan sisa.";
    return { error: msg };
  }
}

export async function deleteSavingsWithdrawal(id: string) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return { error: "Silakan login kembali." };
    }

    const { data: existing, error: fetchErr } = await supabase
      .from("savings_withdrawals")
      .select("id, account_id, amount, withdrawal_date")
      .eq("id", id)
      .eq("user_id", user.id)
      .single();

    if (fetchErr || !existing) {
      return { error: "Riwayat penarikan tidak ditemukan." };
    }

    const { data: currentBal, error: balErr } = await supabase.rpc(
      "get_account_balance",
      {
        p_account_id: existing.account_id,
        p_ref_date: existing.withdrawal_date,
      }
    );

    if (balErr || currentBal === null) {
      return { error: "Gagal memverifikasi saldo akun tujuan." };
    }

    const projected = Number(currentBal) - Number(existing.amount);
    if (projected < 0) {
      return {
        error:
          "Penarikan tidak dapat dibatalkan karena sebagian dananya sudah dipakai untuk pengeluaran bulan ini.",
      };
    }

    const { error } = await supabase
      .from("savings_withdrawals")
      .delete()
      .eq("id", id)
      .eq("user_id", user.id);

    if (error) throw error;

    revalidateFinancePaths();
    return { success: true };
  } catch (err: unknown) {
    const msg =
      err instanceof Error ? err.message : "Gagal membatalkan penarikan.";
    return { error: msg };
  }
}