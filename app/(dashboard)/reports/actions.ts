"use server";

import { createClient } from "@/lib/supabase/server";
import { revalidatePath } from "next/cache";

export async function triggerMonthlyRecapNow(mode: "previous" | "current") {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { error: "Sesi habis. Silakan login kembali." };
  }

  // Hitung tanggal sesuai WIB (Asia/Jakarta)
  const nowWib = new Date(
    new Date().toLocaleString("en-US", { timeZone: "Asia/Jakarta" })
  );

  let targetYear = nowWib.getFullYear();
  let targetMonth = nowWib.getMonth() + 1; // 1-12

  if (mode === "previous") {
    targetMonth -= 1;
    if (targetMonth === 0) {
      targetMonth = 12;
      targetYear -= 1;
    }
  }

  const { data, error } = await supabase.rpc("process_user_monthly_recap", {
    p_user_id: user.id,
    p_target_year: targetYear,
    p_target_month: targetMonth,
  });

  if (error) {
    return { error: error.message };
  }

  revalidatePath("/reports");
  revalidatePath("/dashboard");
  revalidatePath("/accounts");
  revalidatePath("/transactions");

  if (!data) {
    return {
      success: true,
      message: `Periode ${targetYear}-${String(targetMonth).padStart(
        2,
        "0"
      )} sudah pernah direkap sebelumnya.`,
    };
  }

  return {
    success: true,
    message: `Tutup buku ${targetYear}-${String(targetMonth).padStart(
      2,
      "0"
    )} berhasil! Saldo harian telah direset ke Rp0 dan masuk ke Akun Sisa & Rekapan.`,
  };
}