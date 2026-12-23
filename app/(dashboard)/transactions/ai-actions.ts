"use server";

import { createClient } from "@/lib/supabase/server";
import { revalidatePath } from "next/cache";
import { callGemini, GeminiMessage } from "@/lib/gemini";
import { formatRupiah } from "@/lib/utils";

interface SimpleAccount {
  id: string;
  name: string;
  initial_balance?: number;
}

interface SimpleCategory {
  id: string;
  name: string;
  type: "income" | "expense";
}

// Helper internal untuk menghitung saldo riil tiap akun
async function getAccountsWithRealBalance(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
  fallbackAccounts: SimpleAccount[] = []
) {
  const { data: dbAccounts } = await supabase
    .from("accounts")
    .select("id, name, type, initial_balance")
    .eq("user_id", userId);

  const accounts =
    dbAccounts && dbAccounts.length > 0 ? dbAccounts : fallbackAccounts;

  const { data: allTx } = await supabase
    .from("transactions")
    .select("account_id, amount, type")
    .eq("user_id", userId);

  const balanceMap: Record<string, number> = {};
  for (const acc of accounts) {
    balanceMap[acc.id] = Number(acc.initial_balance) || 0;
  }

  for (const tx of allTx || []) {
    if (balanceMap[tx.account_id] !== undefined) {
      const amt = Number(tx.amount) || 0;
      balanceMap[tx.account_id] += tx.type === "income" ? amt : -amt;
    }
  }

  return accounts.map((acc) => ({
    ...acc,
    real_balance: balanceMap[acc.id] ?? 0,
  }));
}

function cleanJsonText(raw: string): string {
  return raw.replace(/```json/gi, "").replace(/```/g, "").trim();
}

// ============================================================================
// 1. INPUT CEPAT BAHASA ALAMI (DIPERBAIKI & LEBIH RINGAN)
// ============================================================================
export async function addTransactionWithAI(
  promptText: string,
  clientAccounts: SimpleAccount[] = [],
  clientCategories: SimpleCategory[] = []
) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) return { error: "Sesi habis. Silakan login kembali." };

    const accounts = await getAccountsWithRealBalance(
      supabase,
      user.id,
      clientAccounts
    );
    if (accounts.length === 0) {
      return { error: "Buat minimal 1 Akun Kas terlebih dahulu di menu Akun Kas." };
    }

    const { data: dbCategories } = await supabase
      .from("categories")
      .select("id, name, type")
      .eq("user_id", user.id);

    const categories: SimpleCategory[] =
      dbCategories && dbCategories.length > 0
        ? (dbCategories as SimpleCategory[])
        : clientCategories;

    // Ambil 25 transaksi terakhir saja agar payload ke Gemini tetap ringan & cepat
    const { data: recentTx } = await supabase
      .from("transactions")
      .select("amount, type, description, transaction_date, categories(name), accounts(name)")
      .eq("user_id", user.id)
      .order("transaction_date", { ascending: false })
      .limit(25);

    const today = new Date().toISOString().split("T")[0];

    const systemInstruction = `Kamu adalah asisten pencatat buku kas mahasiswa Indonesia. Tanggal hari ini: ${today}.
Tugasmu menentukan apakah input user adalah PENCATATAN TRANSAKSI ("transaction") atau PERTANYAAN/REKAP ("query").

Daftar Akun Kas User:
${JSON.stringify(accounts.map((a) => ({ id: a.id, name: a.name, saldo: a.real_balance })))}

Daftar Kategori User:
${JSON.stringify(categories.map((c) => ({ id: c.id, name: c.name, type: c.type })))}

25 Transaksi Terakhir:
${JSON.stringify(recentTx || [])}

WAJIB balas HANYA dalam format JSON valid berikut:
Jika input adalah pencatatan transaksi:
{
  "intent": "transaction",
  "type": "expense" | "income",
  "amount": number (angka bulat Rupiah, misal 22rb = 22000),
  "account_id": "id akun yang paling cocok, atau id akun pertama jika tidak disebut",
  "category_id": "id kategori yang paling cocok sesuai type",
  "description": "deskripsi singkat dan rapi",
  "transaction_date": "YYYY-MM-DD (default ${today})"
}

Jika input adalah pertanyaan tentang saldo/pengeluaran/rekap:
{
  "intent": "query",
  "answer": "Jawaban singkat, jelas, bahasa Indonesia santai, boleh pakai tag <b> untuk angka penting"
}`;

    const aiRes = await callGemini({
      systemInstruction,
      contents: [{ role: "user", parts: [{ text: promptText }] }],
      jsonMode: true,
      temperature: 0.1,
    });

    if (aiRes.error || !aiRes.text) {
      return { error: aiRes.error || "Gagal memproses perintah AI." };
    }

    const parsed = JSON.parse(cleanJsonText(aiRes.text));

    if (parsed.intent === "query") {
      return {
        success: true,
        isQuery: true,
        message: parsed.answer || "Data berhasil dibaca.",
      };
    }

    const amount = Math.round(Number(parsed.amount));
    if (!amount || amount <= 0) {
      return { error: "Nominal transaksi tidak terbaca. Contoh: 'Makan siang 20rb pakai Cash'." };
    }

    const txType: "income" | "expense" =
      parsed.type === "income" ? "income" : "expense";

    const selectedAccount =
      accounts.find((a) => a.id === parsed.account_id) || accounts[0];

    if (txType === "expense" && selectedAccount.real_balance < amount) {
      return {
        error: `Saldo akun ${selectedAccount.name} tidak cukup (tersisa ${formatRupiah(
          selectedAccount.real_balance
        )}, dibutuhkan ${formatRupiah(amount)}).`,
      };
    }

    const matchedCategory =
      categories.find((c) => c.id === parsed.category_id && c.type === txType) ||
      categories.find((c) => c.type === txType) ||
      categories[0];

    if (!matchedCategory) {
      return { error: "Buat minimal 1 Kategori terlebih dahulu di menu Kategori." };
    }

    const { error: insertError } = await supabase.from("transactions").insert({
      user_id: user.id,
      account_id: selectedAccount.id,
      category_id: matchedCategory.id,
      amount,
      type: txType,
      description: parsed.description || promptText,
      transaction_date: parsed.transaction_date || today,
    });

    if (insertError) throw insertError;

    revalidatePath("/transactions");
    revalidatePath("/dashboard");
    revalidatePath("/accounts");
    revalidatePath("/reports");

    const label = txType === "income" ? "Pemasukan" : "Pengeluaran";
    return {
      success: true,
      isQuery: false,
      message: `<b>${label} tercatat!</b> ${parsed.description || promptText} sebesar <b>${formatRupiah(
        amount
      )}</b> (${selectedAccount.name} · ${matchedCategory.name}).`,
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Terjadi kesalahan sistem.";
    return { error: msg };
  }
}

// ============================================================================
// 2. SCAN FOTO STRUK / BUKTI TRANSFER -> OTOMATIS MASUK TRANSAKSI
// ============================================================================
export async function scanReceiptAndAddTransaction(
  imageBase64: string,
  mimeType: string,
  clientAccounts: SimpleAccount[] = [],
  clientCategories: SimpleCategory[] = []
) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) return { error: "Sesi habis. Silakan login kembali." };

    const accounts = await getAccountsWithRealBalance(
      supabase,
      user.id,
      clientAccounts
    );
    if (accounts.length === 0) {
      return { error: "Buat minimal 1 Akun Kas terlebih dahulu sebelum scan struk." };
    }

    const { data: dbCategories } = await supabase
      .from("categories")
      .select("id, name, type")
      .eq("user_id", user.id);

    const categories: SimpleCategory[] =
      dbCategories && dbCategories.length > 0
        ? (dbCategories as SimpleCategory[])
        : clientCategories;

    const today = new Date().toISOString().split("T")[0];

    const systemInstruction = `Kamu adalah OCR & parser struk keuangan Indonesia (struk kasir, Indomaret/Alfamart, nota makan, bukti transfer m-banking, QRIS, GoPay, DANA, OVO).
Tanggal hari ini: ${today}.

Daftar Akun Kas User:
${JSON.stringify(accounts.map((a) => ({ id: a.id, name: a.name })))}

Daftar Kategori User:
${JSON.stringify(categories.map((c) => ({ id: c.id, name: c.name, type: c.type })))}

Analisa foto yang dikirim dan balas HANYA JSON valid:
{
  "is_valid_receipt": boolean (false jika gambar bukan struk/nota/bukti transaksi sama sekali),
  "reason": "alasan singkat jika is_valid_receipt false",
  "type": "expense" | "income" (default "expense", gunakan "income" jika jelas bukti uang masuk/transfer diterima),
  "amount": number (ambil TOTAL AKHIR / GRAND TOTAL dalam Rupiah tanpa titik/koma),
  "description": "Nama toko/merchant + ringkasan item singkat (maks 60 karakter)",
  "transaction_date": "YYYY-MM-DD (ambil dari struk jika terbaca jelas, jika tidak pakai ${today})",
  "account_id": "pilih id akun yang paling cocok dengan metode bayar di struk (misal QRIS/GoPay/BCA/Tunai), jika tidak jelas pilih akun pertama",
  "category_id": "pilih id kategori yang paling cocok sesuai jenis belanja dan type"
}`;

    const aiRes = await callGemini({
      systemInstruction,
      contents: [
        {
          role: "user",
          parts: [
            { text: "Baca struk/bukti transaksi pada gambar ini dan ekstrak datanya ke JSON." },
            { inlineData: { mimeType, data: imageBase64 } },
          ],
        },
      ],
      jsonMode: true,
      temperature: 0.1,
    });

    if (aiRes.error || !aiRes.text) {
      return { error: aiRes.error || "Gagal membaca foto struk." };
    }

    const parsed = JSON.parse(cleanJsonText(aiRes.text));

    if (!parsed.is_valid_receipt) {
      return {
        error:
          parsed.reason ||
          "Foto tidak terdeteksi sebagai struk atau bukti transaksi yang jelas. Coba foto ulang dengan pencahayaan terang.",
      };
    }

    const amount = Math.round(Number(parsed.amount));
    if (!amount || amount <= 0) {
      return { error: "Total nominal pada struk tidak terbaca dengan jelas." };
    }

    const txType: "income" | "expense" =
      parsed.type === "income" ? "income" : "expense";

    const selectedAccount =
      accounts.find((a) => a.id === parsed.account_id) || accounts[0];

    if (txType === "expense" && selectedAccount.real_balance < amount) {
      return {
        error: `Struk terbaca: "${parsed.description}" (${formatRupiah(
          amount
        )}), tetapi saldo ${selectedAccount.name} hanya ${formatRupiah(
          selectedAccount.real_balance
        )}. Tambah saldo dulu atau catat manual ke akun lain.`,
      };
    }

    const matchedCategory =
      categories.find((c) => c.id === parsed.category_id && c.type === txType) ||
      categories.find((c) => c.type === txType) ||
      categories[0];

    if (!matchedCategory) {
      return { error: "Buat minimal 1 Kategori terlebih dahulu di menu Kategori." };
    }

    const { error: insertError } = await supabase.from("transactions").insert({
      user_id: user.id,
      account_id: selectedAccount.id,
      category_id: matchedCategory.id,
      amount,
      type: txType,
      description: parsed.description || "Transaksi dari Scan Struk",
      transaction_date: parsed.transaction_date || today,
    });

    if (insertError) throw insertError;

    revalidatePath("/transactions");
    revalidatePath("/dashboard");
    revalidatePath("/accounts");
    revalidatePath("/reports");

    return {
      success: true,
      isQuery: false,
      message: `<b>Struk berhasil masuk transaksi!</b> ${
        parsed.description
      } sebesar <b>${formatRupiah(amount)}</b> · Akun: <b>${
        selectedAccount.name
      }</b> · Kategori: <b>${matchedCategory.name}</b> (${
        parsed.transaction_date || today
      }).`,
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Gagal memproses gambar struk.";
    return { error: msg };
  }
}

// ============================================================================
// 3. CHATBOT ASISTEN KEUANGAN (MULTI-TURN)
// ============================================================================
export async function chatWithFinanceAI(
  messages: Array<{ role: "user" | "model"; text: string }>
) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) return { error: "Sesi habis. Silakan login kembali." };

    const accounts = await getAccountsWithRealBalance(supabase, user.id);
    const totalLiquidity = accounts.reduce((sum, a) => sum + a.real_balance, 0);

    // Hitung ringkasan bulan berjalan
    const now = new Date();
    const firstDayOfMonth = `${now.getFullYear()}-${String(
      now.getMonth() + 1
    ).padStart(2, "0")}-01`;

    const { data: monthTx } = await supabase
      .from("transactions")
      .select("amount, type, description, transaction_date, categories(name), accounts(name)")
      .eq("user_id", user.id)
      .gte("transaction_date", firstDayOfMonth)
      .order("transaction_date", { ascending: false })
      .limit(35);

    let monthIncome = 0;
    let monthExpense = 0;
    for (const tx of monthTx || []) {
      const amt = Number(tx.amount) || 0;
      if (tx.type === "income") monthIncome += amt;
      else monthExpense += amt;
    }

    const today = now.toISOString().split("T")[0];

    const systemInstruction = `Kamu adalah "FinBot", asisten keuangan pribadi khusus mahasiswa di aplikasi Student Finance Tracker.
Gaya bicara: ramah, ringkas, to the point, pakai Bahasa Indonesia kasual yang sopan, dan selalu pakai format Rupiah (contoh: Rp25.000).
Tanggal hari ini: ${today}.

DATA KEUANGAN REAL-TIME USER SAAT INI:
- Total Likuiditas Semua Akun: ${formatRupiah(totalLiquidity)}
- Rincian Saldo Akun: ${JSON.stringify(
      accounts.map((a) => ({ akun: a.name, saldo: a.real_balance }))
    )}
- Pemasukan Bulan Ini: ${formatRupiah(monthIncome)}
- Pengeluaran Bulan Ini: ${formatRupiah(monthExpense)}
- Selisih Bulan Ini: ${formatRupiah(monthIncome - monthExpense)}
- Transaksi Terbaru Bulan Ini (maks 35): ${JSON.stringify(monthTx || [])}

Aturan:
1. Jawab berdasarkan data real-time di atas. Jangan mengarang angka.
2. Jika user meminta saran hemat atau pembagian budget kuliah/kos, berikan langkah konkret sesuai sisa saldo mereka.
3. Jawab dengan paragraf singkat atau poin-poin rapi (jangan terlalu panjang).`;

    // Kirim maksimal 10 pesan terakhir agar hemat token dan respon cepat
    const recentHistory: GeminiMessage[] = messages.slice(-10).map((m) => ({
      role: m.role,
      parts: [{ text: m.text }],
    }));

    const aiRes = await callGemini({
      systemInstruction,
      contents: recentHistory,
      jsonMode: false,
      temperature: 0.4,
    });

    if (aiRes.error || !aiRes.text) {
      return { error: aiRes.error || "FinBot sedang tidak bisa merespon." };
    }

    return { success: true, reply: aiRes.text };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Gagal terhubung ke FinBot.";
    return { error: msg };
  }
}