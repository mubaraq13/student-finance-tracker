"use server";

import { createClient } from "@/lib/supabase/server";
import { callGemini, GeminiMessage } from "@/lib/gemini";
import { formatRupiah } from "@/lib/utils";
import { TransactionType } from "@/types";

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

export interface AiTransactionDraft {
  type: TransactionType;
  amount: number;
  account_id: string;
  to_account_id?: string | null;
  category_id?: string | null;
  description: string;
  transaction_date: string;
  source: "ai" | "receipt";
}

export type AiTransactionActionResult =
  | {
      error: string;
      success?: false;
      isQuery?: undefined;
      message?: undefined;
      draft?: undefined;
    }
  | {
      success: true;
      error?: undefined;
      isQuery: true;
      message: string;
      draft?: undefined;
    }
  | {
      success: true;
      error?: undefined;
      isQuery: false;
      draft: AiTransactionDraft;
      message?: undefined;
    };

function getTodayWib(): string {
  return new Date().toLocaleDateString("en-CA", {
    timeZone: "Asia/Jakarta",
  });
}

function cleanJsonText(raw: string): string {
  return raw.replace(/```json/gi, "").replace(/```/g, "").trim();
}

function normalizeDateOrToday(raw: unknown, fallback: string): string {
  if (typeof raw === "string" && /^\d{4}-\d{2}-\d{2}$/.test(raw.trim())) {
    return raw.trim();
  }
  return fallback;
}

// Ambil saldo bulan berjalan semua akun langsung dari SUM database
async function getAccountsWithRealBalance(
  supabase: Awaited<ReturnType<typeof createClient>>,
  fallbackAccounts: SimpleAccount[] = []
) {
  const { data: summaryRows } = await supabase.rpc(
    "get_account_balances_summary"
  );

  if (Array.isArray(summaryRows) && summaryRows.length > 0) {
    return summaryRows.map((a: any) => ({
      id: String(a.id),
      name: String(a.name),
      type: String(a.type || ""),
      initial_balance: Number(a.initial_balance) || 0,
      real_balance: Number(a.current_balance) || 0,
    }));
  }

  return fallbackAccounts.map((acc) => ({
    id: acc.id,
    name: acc.name,
    type: "",
    initial_balance: Number(acc.initial_balance) || 0,
    real_balance: Number(acc.initial_balance) || 0,
  }));
}

async function getCurrentMonthSummaryFromDb(
  supabase: Awaited<ReturnType<typeof createClient>>,
  todayWib: string
) {
  const year = Number(todayWib.slice(0, 4));
  const month = Number(todayWib.slice(5, 7));

  const [monthlyRes, savingsRes] = await Promise.all([
    supabase.rpc("get_monthly_recap_isolated", {
      p_year: year,
      p_account_id: null,
    }),
    supabase.rpc("get_savings_summary"),
  ]);

  const currentRow = Array.isArray(monthlyRes.data)
    ? monthlyRes.data.find((r: any) => Number(r.month) === month)
    : null;

  const rawSavings = Array.isArray(savingsRes.data)
    ? savingsRes.data[0]
    : savingsRes.data;

  return {
    availableSavings: Number(rawSavings?.available_savings) || 0,
    withdrawnThisMonth: Number(currentRow?.tarik_sisa) || 0,
    monthIncome: Number(currentRow?.pemasukan) || 0,
    monthExpense: Number(currentRow?.pengeluaran) || 0,
    monthBalance: Number(currentRow?.sisa_bulan) || 0,
  };
}

// ============================================================================
// 1. INPUT CEPAT BAHASA ALAMI -> MENGHASILKAN DRAFT UNTUK KONFIRMASI USER
// ============================================================================
export async function addTransactionWithAI(
  promptText: string,
  clientAccounts: SimpleAccount[] = [],
  clientCategories: SimpleCategory[] = []
): Promise<AiTransactionActionResult> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) return { error: "Sesi habis. Silakan login kembali." };

    const today = getTodayWib();
    const firstDayOfMonth = `${today.slice(0, 7)}-01`;

    const [accounts, monthSummary, dbCategoriesRes, recentTxRes] =
      await Promise.all([
        getAccountsWithRealBalance(supabase, clientAccounts),
        getCurrentMonthSummaryFromDb(supabase, today),
        supabase
          .from("categories")
          .select("id, name, type")
          .eq("user_id", user.id),
        supabase
          .from("transactions")
          .select(
            "amount, type, description, transaction_date, categories(name), accounts(name)"
          )
          .eq("user_id", user.id)
          .gte("transaction_date", firstDayOfMonth)
          .order("transaction_date", { ascending: false })
          .limit(25),
      ]);

    if (accounts.length === 0) {
      return {
        error: "Buat minimal 1 Akun Kas terlebih dahulu di menu Akun Kas.",
      };
    }

    const categories: SimpleCategory[] =
      dbCategoriesRes.data && dbCategoriesRes.data.length > 0
        ? (dbCategoriesRes.data as SimpleCategory[])
        : clientCategories;

    const systemInstruction = `Kamu adalah asisten pencatat buku kas mahasiswa Indonesia. Tanggal hari ini (WIB): ${today}.
Tugasmu menentukan apakah input user adalah PENCATATAN TRANSAKSI ("transaction") atau PERTANYAAN/REKAP ("query").

Daftar Akun Kas User (Saldo Bulan Berjalan):
${JSON.stringify(
  accounts.map((a) => ({ id: a.id, name: a.name, saldo: a.real_balance }))
)}

Ringkasan Keuangan Saat Ini (Terpisah per Bulan):
- Tabungan Sisa Bulan Lalu (Terpisah): ${formatRupiah(monthSummary.availableSavings)}
- Penarikan Tabungan Sisa Bulan Ini: ${formatRupiah(monthSummary.withdrawnThisMonth)}
- Pemasukan Bulan Ini: ${formatRupiah(monthSummary.monthIncome)}
- Pengeluaran Bulan Ini: ${formatRupiah(monthSummary.monthExpense)}
- Saldo Kas Bulan Ini: ${formatRupiah(monthSummary.monthBalance)}

Daftar Kategori User:
${JSON.stringify(
  categories.map((c) => ({ id: c.id, name: c.name, type: c.type }))
)}

25 Transaksi Terbaru Bulan Ini:
${JSON.stringify(recentTxRes.data || [])}

WAJIB balas HANYA dalam format JSON valid berikut:
Jika input adalah pencatatan transaksi (pemasukan, pengeluaran, atau transfer antar akun):
{
  "intent": "transaction",
  "type": "expense" | "income" | "transfer",
  "amount": number (angka bulat Rupiah, misal 22rb = 22000),
  "account_id": "id akun asal/utama yang paling cocok, atau id akun pertama jika tidak disebut",
  "to_account_id": "khusus jika type transfer: id akun tujuan (harus berbeda dari account_id), selain transfer isi null",
  "category_id": "id kategori yang paling cocok sesuai type (isi null jika type transfer)",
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
        message: String(parsed.answer || "Data berhasil dibaca."),
      };
    }

    const amount = Math.round(Number(parsed.amount));
    if (!Number.isFinite(amount) || amount <= 0) {
      return {
        error:
          "Nominal transaksi tidak terbaca. Contoh: 'Makan siang 20rb pakai Cash'.",
      };
    }

    const txType: TransactionType =
      parsed.type === "income"
        ? "income"
        : parsed.type === "transfer" && accounts.length >= 2
        ? "transfer"
        : "expense";

    const selectedAccount =
      accounts.find((a) => a.id === parsed.account_id) || accounts[0];

    let toAccountId: string | null = null;
    let categoryId: string | null = null;

    if (txType === "transfer") {
      const targetAccount =
        accounts.find(
          (a) => a.id === parsed.to_account_id && a.id !== selectedAccount.id
        ) || accounts.find((a) => a.id !== selectedAccount.id);

      toAccountId = targetAccount ? targetAccount.id : null;
    } else {
      const matchedCategory =
        categories.find(
          (c) => c.id === parsed.category_id && c.type === txType
        ) || categories.find((c) => c.type === txType);

      if (!matchedCategory) {
        const jenisLabel = txType === "income" ? "Pemasukan" : "Pengeluaran";
        return {
          error: `Belum ada kategori ${jenisLabel}. Silakan buat kategori ${jenisLabel} terlebih dahulu di menu Kategori.`,
        };
      }
      categoryId = matchedCategory.id;
    }

    const draft: AiTransactionDraft = {
      type: txType,
      amount,
      account_id: selectedAccount.id,
      to_account_id: toAccountId,
      category_id: categoryId,
      description: String(parsed.description || promptText).trim(),
      transaction_date: normalizeDateOrToday(parsed.transaction_date, today),
      source: "ai",
    };

    return {
      success: true,
      isQuery: false,
      draft,
    };
  } catch (err: unknown) {
    const msg =
      err instanceof Error ? err.message : "Terjadi kesalahan sistem.";
    return { error: msg };
  }
}

// ============================================================================
// 2. SCAN FOTO STRUK / BUKTI TRANSFER -> MENGHASILKAN DRAFT UNTUK KONFIRMASI
// ============================================================================
export async function scanReceiptAndAddTransaction(
  imageBase64: string,
  mimeType: string,
  clientAccounts: SimpleAccount[] = [],
  clientCategories: SimpleCategory[] = []
): Promise<AiTransactionActionResult> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) return { error: "Sesi habis. Silakan login kembali." };

    const [accounts, dbCategoriesRes] = await Promise.all([
      getAccountsWithRealBalance(supabase, clientAccounts),
      supabase.from("categories").select("id, name, type").eq("user_id", user.id),
    ]);

    if (accounts.length === 0) {
      return {
        error:
          "Buat minimal 1 Akun Kas terlebih dahulu sebelum scan struk.",
      };
    }

    const categories: SimpleCategory[] =
      dbCategoriesRes.data && dbCategoriesRes.data.length > 0
        ? (dbCategoriesRes.data as SimpleCategory[])
        : clientCategories;

    const today = getTodayWib();

    const systemInstruction = `Kamu adalah OCR & parser struk keuangan Indonesia (struk kasir, Indomaret/Alfamart, nota makan, bukti transfer m-banking, QRIS, GoPay, DANA, OVO).
Tanggal hari ini (WIB): ${today}.

Daftar Akun Kas User:
${JSON.stringify(accounts.map((a) => ({ id: a.id, name: a.name })))}

Daftar Kategori User:
${JSON.stringify(
  categories.map((c) => ({ id: c.id, name: c.name, type: c.type }))
)}

Analisa foto yang dikirim dan balas HANYA JSON valid:
{
  "is_valid_receipt": boolean (false jika gambar bukan struk/nota/bukti transaksi sama sekali),
  "reason": "alasan singkat jika is_valid_receipt false",
  "type": "expense" | "income" | "transfer" (default "expense", gunakan "income" jika bukti uang masuk diterima, atau "transfer" jika jelas pindah dana antar rekening milik sendiri),
  "amount": number (ambil TOTAL AKHIR / GRAND TOTAL dalam Rupiah tanpa titik/koma),
  "description": "Nama toko/merchant + ringkasan item singkat (maks 60 karakter)",
  "transaction_date": "YYYY-MM-DD (ambil dari struk jika terbaca jelas, jika tidak pakai ${today})",
  "account_id": "pilih id akun yang paling cocok dengan metode bayar di struk (misal QRIS/GoPay/BCA/Tunai), jika tidak jelas pilih akun pertama",
  "to_account_id": "khusus jika type transfer: id akun tujuan, selain itu null",
  "category_id": "pilih id kategori yang paling cocok sesuai jenis belanja dan type (null jika transfer)"
}`;

    const aiRes = await callGemini({
      systemInstruction,
      contents: [
        {
          role: "user",
          parts: [
            {
              text: "Baca struk/bukti transaksi pada gambar ini dan ekstrak datanya ke JSON.",
            },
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
    if (!Number.isFinite(amount) || amount <= 0) {
      return { error: "Total nominal pada struk tidak terbaca dengan jelas." };
    }

    const txType: TransactionType =
      parsed.type === "income"
        ? "income"
        : parsed.type === "transfer" && accounts.length >= 2
        ? "transfer"
        : "expense";

    const selectedAccount =
      accounts.find((a) => a.id === parsed.account_id) || accounts[0];

    let toAccountId: string | null = null;
    let categoryId: string | null = null;

    if (txType === "transfer") {
      const targetAccount =
        accounts.find(
          (a) => a.id === parsed.to_account_id && a.id !== selectedAccount.id
        ) || accounts.find((a) => a.id !== selectedAccount.id);

      toAccountId = targetAccount ? targetAccount.id : null;
    } else {
      const matchedCategory =
        categories.find(
          (c) => c.id === parsed.category_id && c.type === txType
        ) || categories.find((c) => c.type === txType);

      if (!matchedCategory) {
        const jenisLabel = txType === "income" ? "Pemasukan" : "Pengeluaran";
        return {
          error: `Belum ada kategori ${jenisLabel}. Silakan buat kategori ${jenisLabel} terlebih dahulu di menu Kategori.`,
        };
      }
      categoryId = matchedCategory.id;
    }

    const draft: AiTransactionDraft = {
      type: txType,
      amount,
      account_id: selectedAccount.id,
      to_account_id: toAccountId,
      category_id: categoryId,
      description: String(
        parsed.description || "Transaksi dari Scan Struk"
      ).trim(),
      transaction_date: normalizeDateOrToday(parsed.transaction_date, today),
      source: "receipt",
    };

    return {
      success: true,
      isQuery: false,
      draft,
    };
  } catch (err: unknown) {
    const msg =
      err instanceof Error ? err.message : "Gagal memproses gambar struk.";
    return { error: msg };
  }
}

// ============================================================================
// 3. CHATBOT ASISTEN KEUANGAN (MULTI-TURN, TOTAL AKURAT DARI DATABASE)
// ============================================================================
export async function chatWithFinanceAI(
  messages: Array<{
    role: "user" | "model" | "assistant";
    text?: string;
    content?: string;
  }>
) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) return { error: "Sesi habis. Silakan login kembali." };

    const today = getTodayWib();
    const firstDayOfMonth = `${today.slice(0, 7)}-01`;

    const [accounts, monthSummary, recentMonthTxRes] = await Promise.all([
      getAccountsWithRealBalance(supabase),
      getCurrentMonthSummaryFromDb(supabase, today),
      supabase
        .from("transactions")
        .select(
          "amount, type, description, transaction_date, categories(name), accounts(name)"
        )
        .eq("user_id", user.id)
        .gte("transaction_date", firstDayOfMonth)
        .lte("transaction_date", today)
        .order("transaction_date", { ascending: false })
        .limit(35),
    ]);

    const totalMonthlyBalance = accounts.reduce(
      (sum, a) => sum + a.real_balance,
      0
    );
    const {
      availableSavings,
      withdrawnThisMonth,
      monthIncome,
      monthExpense,
    } = monthSummary;

    const systemInstruction = `Kamu adalah "FinBot", asisten keuangan pribadi khusus mahasiswa di aplikasi Student Finance Tracker.
Gaya bicara: ramah, ringkas, to the point, pakai Bahasa Indonesia kasual yang sopan, dan selalu pakai format Rupiah (contoh: Rp25.000).
Tanggal hari ini (WIB): ${today}.

DATA KEUANGAN REAL-TIME USER (SALDO BULAN INI TERPISAH DARI TABUNGAN SISA BULAN LALU):
- Total Saldo Kas Bulan Ini (Semua Akun): ${formatRupiah(totalMonthlyBalance)}
- Rincian Saldo Bulan Ini per Akun: ${JSON.stringify(
      accounts.map((a) => ({ akun: a.name, saldo: a.real_balance }))
    )}
- Tabungan Sisa Bulan Lalu (Terpisah, bisa ditarik saat butuh): ${formatRupiah(
      availableSavings
    )}
- Dana Ditarik dari Tabungan Sisa Bulan Ini: ${formatRupiah(withdrawnThisMonth)}
- Total Pemasukan Bulan Ini: ${formatRupiah(monthIncome)}
- Total Pengeluaran Bulan Ini: ${formatRupiah(monthExpense)}
- Selisih Pemasukan & Pengeluaran Bulan Ini: ${formatRupiah(
      monthIncome - monthExpense
    )}
- Sampel 35 Transaksi Terbaru Bulan Ini (untuk detail item): ${JSON.stringify(
      recentMonthTxRes.data || []
    )}

Aturan:
1. Untuk angka total saldo bulan ini, Tabungan Sisa bulan lalu, pemasukan, dan pengeluaran bulan ini, WAJIB gunakan angka ringkasan di atas (jangan menjumlahkan ulang dari sampel 35 transaksi).
2. Jika user bertanya tentang sisa uang bulan lalu, jelaskan bahwa uang tersebut tersimpan terpisah di "Tabungan Sisa (Bulan Lalu)" dan dapat ditarik ke bulan ini lewat tombol "Tarik ke Bulan Ini" di Dashboard/Laporan.
3. Jawab dengan paragraf singkat atau poin-poin rapi (jangan terlalu panjang).`;

    const recentHistory: GeminiMessage[] = messages
      .slice(-10)
      .map((m) => ({
        role: (m.role === "user" ? "user" : "model") as "user" | "model",
        text: (m.text ?? m.content ?? "").trim(),
      }))
      .filter((m) => m.text.length > 0)
      .map((m) => ({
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
    const msg =
      err instanceof Error ? err.message : "Gagal terhubung ke FinBot.";
    return { error: msg };
  }
}