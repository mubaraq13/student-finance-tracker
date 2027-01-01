"use client";

import { useState, useMemo, useEffect, useRef } from "react";
import {
  Search,
  Pencil,
  Trash2,
  Eye,
  X,
  Camera,
  ArrowLeftRight,
} from "lucide-react";
import Link from "next/link";
import { Account, Category, Transaction, TransactionType } from "@/types";
import { formatRupiah, formatDateID } from "@/lib/utils";
import {
  addTransaction,
  updateTransaction,
  deleteTransaction,
} from "@/app/(dashboard)/transactions/actions";
import {
  addTransactionWithAI,
  scanReceiptAndAddTransaction,
  AiTransactionDraft,
} from "@/app/(dashboard)/transactions/ai-actions";

interface TransactionManagerProps {
  initialTransactions: Transaction[];
  accounts: Account[];
  categories: Category[];
}

function getTodayWib(): string {
  return new Date().toLocaleDateString("en-CA", {
    timeZone: "Asia/Jakarta",
  });
}

function getCurrentMonthLabelWib(): string {
  return new Date().toLocaleDateString("id-ID", {
    month: "long",
    year: "numeric",
    timeZone: "Asia/Jakarta",
  });
}

// Helper kompresi gambar di sisi client agar tidak melebihi batas Server Action
async function compressImageToBase64(
  file: File
): Promise<{ base64: string; mimeType: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (event) => {
      const img = new Image();
      img.onload = () => {
        const MAX_WIDTH = 1024;
        let width = img.width;
        let height = img.height;

        if (width > MAX_WIDTH) {
          height = Math.round((height * MAX_WIDTH) / width);
          width = MAX_WIDTH;
        }

        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) return reject(new Error("Gagal memproses kanvas gambar."));

        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL("image/jpeg", 0.75);
        const base64 = dataUrl.split(",")[1];
        resolve({ base64, mimeType: "image/jpeg" });
      };
      img.onerror = () => reject(new Error("File bukan gambar yang valid."));
      img.src = event.target?.result as string;
    };
    reader.onerror = () => reject(new Error("Gagal membaca file gambar."));
    reader.readAsDataURL(file);
  });
}

export default function TransactionManager({
  initialTransactions,
  accounts,
  categories,
}: TransactionManagerProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [filterType, setFilterType] = useState<string>("all");
  const [filterCategory, setFilterCategory] = useState<string>("all");
  const [startDate, setStartDate] = useState<string>("");
  const [endDate, setEndDate] = useState<string>("");

  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);
  const [draftTx, setDraftTx] = useState<AiTransactionDraft | null>(null);
  const [formKey, setFormKey] = useState(0);
  const [detailTx, setDetailTx] = useState<Transaction | null>(null);

  const todayStr = getTodayWib();
  const currentPeriodLabel = getCurrentMonthLabelWib();

  const [formType, setFormType] = useState<TransactionType>("expense");
  const [selectedAccountId, setSelectedAccountId] = useState<string>(
    accounts[0]?.id || ""
  );
  const [selectedToAccountId, setSelectedToAccountId] = useState<string>(
    accounts[1]?.id || ""
  );
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [actionAlert, setActionAlert] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const [aiInput, setAiInput] = useState("");
  const [isAiProcessing, setIsAiProcessing] = useState(false);
  const [isScanningReceipt, setIsScanningReceipt] = useState(false);
  const [aiFeedback, setAiFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const accountNameMap = useMemo(() => {
    const map: Record<string, string> = {};
    accounts.forEach((a) => {
      map[a.id] = a.name;
    });
    return map;
  }, [accounts]);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setIsFormOpen(false);
        setDraftTx(null);
        setDetailTx(null);
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  const availableCategories = useMemo(() => {
    if (formType === "transfer") return [];
    return categories.filter((c) => c.type === formType);
  }, [categories, formType]);

  const filteredTransactions = useMemo(() => {
    return initialTransactions.filter((tx) => {
      const q = searchQuery.toLowerCase();
      const toAccName = tx.to_account_id
        ? accountNameMap[tx.to_account_id] || ""
        : "";
      const matchSearch =
        !q ||
        (tx.description && tx.description.toLowerCase().includes(q)) ||
        (tx.categories?.name &&
          tx.categories.name.toLowerCase().includes(q)) ||
        (tx.accounts?.name && tx.accounts.name.toLowerCase().includes(q)) ||
        toAccName.toLowerCase().includes(q);

      const matchType = filterType === "all" || tx.type === filterType;
      const matchCategory =
        filterCategory === "all" || tx.category_id === filterCategory;
      const matchStart = !startDate || tx.transaction_date >= startDate;
      const matchEnd = !endDate || tx.transaction_date <= endDate;

      return (
        matchSearch && matchType && matchCategory && matchStart && matchEnd
      );
    });
  }, [
    initialTransactions,
    accountNameMap,
    searchQuery,
    filterType,
    filterCategory,
    startDate,
    endDate,
  ]);

  function getMappedContext() {
    const mappedAccounts = accounts.map((a) => ({
      id: a.id,
      name: a.name,
      initial_balance: Number(a.initial_balance) || 0,
    }));
    const mappedCategories = categories.map((c) => ({
      id: c.id,
      name: c.name,
      type: c.type,
    }));
    return { mappedAccounts, mappedCategories };
  }

  function openDraftConfirmation(draft: AiTransactionDraft) {
    setEditingTx(null);
    setDraftTx(draft);
    setFormType(draft.type);
    setSelectedAccountId(draft.account_id || accounts[0]?.id || "");
    const fallbackTarget =
      accounts.find((a) => a.id !== draft.account_id)?.id || "";
    setSelectedToAccountId(draft.to_account_id || fallbackTarget);
    setErrorMsg(null);
    setFormKey((k) => k + 1);
    setIsFormOpen(true);
  }

  async function handleAiSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!aiInput.trim()) return;

    setIsAiProcessing(true);
    setAiFeedback(null);

    const { mappedAccounts, mappedCategories } = getMappedContext();
    const res = await addTransactionWithAI(
      aiInput,
      mappedAccounts,
      mappedCategories
    );

    if (res?.error) {
      setAiFeedback({ type: "error", text: res.error });
    } else if (res?.success) {
      if (res.isQuery) {
        setAiFeedback({
          type: "success",
          text: res.message || "Data berhasil dibaca.",
        });
        setAiInput("");
      } else if (res.draft) {
        openDraftConfirmation(res.draft);
      }
    }
    setIsAiProcessing(false);
  }

  async function handleReceiptUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    e.target.value = "";

    setIsScanningReceipt(true);
    setAiFeedback(null);

    try {
      const { base64, mimeType } = await compressImageToBase64(file);
      const { mappedAccounts, mappedCategories } = getMappedContext();

      const res = await scanReceiptAndAddTransaction(
        base64,
        mimeType,
        mappedAccounts,
        mappedCategories
      );

      if (res?.error) {
        setAiFeedback({ type: "error", text: res.error });
      } else if (res?.success && !res.isQuery && res.draft) {
        openDraftConfirmation(res.draft);
      }
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : "Gagal memproses foto struk.";
      setAiFeedback({ type: "error", text: msg });
    } finally {
      setIsScanningReceipt(false);
    }
  }

  function openAddModal() {
    setEditingTx(null);
    setDraftTx(null);
    setFormType("expense");
    const firstId = accounts[0]?.id || "";
    const secondId = accounts.find((a) => a.id !== firstId)?.id || "";
    setSelectedAccountId(firstId);
    setSelectedToAccountId(secondId);
    setErrorMsg(null);
    setFormKey((k) => k + 1);
    setIsFormOpen(true);
  }

  function openEditModal(tx: Transaction) {
    setEditingTx(tx);
    setDraftTx(null);
    setFormType(tx.type);
    setSelectedAccountId(tx.account_id);
    const fallbackTarget =
      accounts.find((a) => a.id !== tx.account_id)?.id || "";
    setSelectedToAccountId(tx.to_account_id || fallbackTarget);
    setErrorMsg(null);
    setFormKey((k) => k + 1);
    setIsFormOpen(true);
  }

  function closeFormModal() {
    setIsFormOpen(false);
    setEditingTx(null);
    setDraftTx(null);
    setErrorMsg(null);
  }

  function handleSourceAccountChange(nextId: string) {
    setSelectedAccountId(nextId);
    if (nextId === selectedToAccountId) {
      const alt = accounts.find((a) => a.id !== nextId)?.id || "";
      setSelectedToAccountId(alt);
    }
  }

  async function handleFormSubmit(formData: FormData) {
    setIsSubmitting(true);
    setErrorMsg(null);

    if (formType === "transfer" && selectedAccountId === selectedToAccountId) {
      setErrorMsg("Akun asal dan akun tujuan transfer tidak boleh sama.");
      setIsSubmitting(false);
      return;
    }

    const res = editingTx
      ? await updateTransaction(formData)
      : await addTransaction(formData);

    setIsSubmitting(false);

    if (res?.error) {
      setErrorMsg(res.error);
    } else {
      const wasDraft = Boolean(draftTx);
      const draftSource = draftTx?.source;
      closeFormModal();
      if (wasDraft) {
        setAiInput("");
        setAiFeedback({
          type: "success",
          text:
            draftSource === "receipt"
              ? "<b>Transaksi dari scan struk berhasil dikonfirmasi dan disimpan!</b>"
              : "<b>Transaksi dari Input Cepat AI berhasil dikonfirmasi dan disimpan!</b>",
        });
        setTimeout(() => setAiFeedback(null), 6000);
      }
    }
  }

  async function handleDelete(tx: Transaction) {
    const label =
      tx.type === "transfer"
        ? `Transfer ke ${
            (tx.to_account_id && accountNameMap[tx.to_account_id]) || "Akun Lain"
          }`
        : tx.description || tx.categories?.name || "ini";

    if (
      !confirm(
        `Hapus transaksi "${label}" sebesar ${formatRupiah(Number(tx.amount))}?`
      )
    ) {
      return;
    }

    setActionAlert(null);
    const res = await deleteTransaction(tx.id);
    if (res?.error) {
      setActionAlert({ type: "error", text: res.error });
    } else {
      setActionAlert({
        type: "success",
        text: "Transaksi berhasil dihapus.",
      });
      setTimeout(() => setActionAlert(null), 4000);
    }
  }

  function renderAccountCell(tx: Transaction) {
    const fromName =
      tx.accounts?.name || accountNameMap[tx.account_id] || "-";
    if (tx.type === "transfer") {
      const toName =
        (tx.to_account_id && accountNameMap[tx.to_account_id]) || "Akun Tujuan";
      return `${fromName} → ${toName}`;
    }
    return fromName;
  }

  function getAmountClass(type: TransactionType) {
    if (type === "income") return "text-[#123C32]";
    if (type === "transfer") return "text-[#1D4ED8]";
    return "text-[#991B1B]";
  }

  function getAmountPrefix(type: TransactionType) {
    if (type === "income") return "+";
    if (type === "transfer") return "⇄ ";
    return "-";
  }

  const isBusy = isAiProcessing || isScanningReceipt;
  const activeDefaults = editingTx || draftTx;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#DCE1DC] pb-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[#4A5450]">
            Buku Besar Mutasi · {currentPeriodLabel}
          </p>
          <h1 className="text-2xl font-bold text-[#252B28] mt-0.5">
            Riwayat Transaksi Bulan Ini
          </h1>
          <p className="text-xs text-[#4A5450] mt-1">
            Menampilkan mutasi periode {currentPeriodLabel}. Riwayat bulan
            sebelumnya tersimpan di menu{" "}
            <Link
              href="/reports"
              className="font-semibold text-[#123C32] hover:underline"
            >
              Laporan
            </Link>
            .
          </p>
        </div>
        <button
          type="button"
          onClick={openAddModal}
          className="inline-flex items-center justify-center min-h-[44px] bg-[#123C32] hover:bg-[#0D2B24] text-white text-sm font-semibold px-4 py-2.5 rounded-lg transition-colors cursor-pointer shrink-0"
        >
          + Catat Transaksi Manual
        </button>
      </div>

      {accounts.length === 0 && (
        <div
          role="alert"
          className="p-4 bg-[#EEF1EC] border border-[#123C32] rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <p className="text-[#252B28] text-sm">
            Kamu belum memiliki <strong>Akun Kas</strong>. Tambahkan minimal satu
            rekening atau dompet sebelum mencatat mutasi.
          </p>
          <Link
            href="/accounts"
            className="inline-flex items-center justify-center min-h-[44px] bg-[#123C32] text-white text-xs font-semibold px-4 py-2 rounded-lg shrink-0"
          >
            Buka Menu Akun Kas
          </Link>
        </div>
      )}

      {accounts.length > 0 && categories.length === 0 && (
        <div
          role="alert"
          className="p-4 bg-[#EEF1EC] border border-[#123C32] rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <p className="text-[#252B28] text-sm">
            Kamu belum membuat <strong>Kategori</strong>. Buat kategori
            Pemasukan atau Pengeluaran sendiri terlebih dahulu sebelum mencatat
            transaksi.
          </p>
          <Link
            href="/categories"
            className="inline-flex items-center justify-center min-h-[44px] bg-[#123C32] text-white text-xs font-semibold px-4 py-2 rounded-lg shrink-0"
          >
            Buat Kategori
          </Link>
        </div>
      )}

      {actionAlert && (
        <div
          role="alert"
          className={`p-3.5 rounded-xl text-sm border font-medium flex items-center justify-between gap-2 ${
            actionAlert.type === "error"
              ? "bg-[#FCE8E8] text-[#991B1B] border-[#991B1B]/30"
              : "bg-[#E3EDE9] text-[#123C32] border-[#123C32]/25"
          }`}
        >
          <span>{actionAlert.text}</span>
          <button
            type="button"
            aria-label="Tutup Pesan"
            onClick={() => setActionAlert(null)}
            className="p-1 rounded hover:bg-black/5 cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>
      )}

      {/* FOCAL POINT: Input Cepat & Scan Foto Struk */}
      <section
        aria-label="Input Cepat Bahasa Alami dan Scan Struk"
        className="bg-[#123C32] text-white rounded-xl p-5 border border-[#123C32]"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3">
          <div>
            <h2 className="font-bold text-base text-white">
              Input Cepat & Scan Struk AI
            </h2>
            <p className="text-xs text-[#E3EDE9]">
              Ketik transaksi (&quot;Makan siang 22rb pakai BCA&quot;, &quot;Transfer 100rb
              dari BCA ke GoPay&quot;) atau upload foto struk. Hasilnya akan
              ditampilkan untuk konfirmasi dulu sebelum disimpan.
            </p>
          </div>
          <span className="self-start sm:self-auto px-2.5 py-1 rounded-md bg-[#B8D978] text-[#123C32] text-[11px] font-bold">
            Konfirmasi Sebelum Simpan
          </span>
        </div>

        <form
          onSubmit={handleAiSubmit}
          className="flex flex-col sm:flex-row gap-2.5"
        >
          <label htmlFor="quick-command-input" className="sr-only">
            Ketik perintah transaksi atau pertanyaan laporan
          </label>
          <input
            id="quick-command-input"
            type="text"
            value={aiInput}
            onChange={(e) => setAiInput(e.target.value)}
            disabled={isBusy || accounts.length === 0}
            placeholder="Ketik mutasi, transfer, atau pertanyaan kas di sini..."
            className="flex-1 min-h-[44px] px-4 py-2.5 text-sm rounded-lg bg-white text-[#252B28] placeholder:text-[#4A5450] border border-transparent focus:outline-none"
          />

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handleReceiptUpload}
            className="hidden"
          />

          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isBusy || accounts.length === 0}
              className="flex-1 sm:flex-none min-h-[44px] px-4 py-2.5 bg-white/10 hover:bg-white/20 disabled:opacity-50 text-white border border-white/25 text-sm font-semibold rounded-lg transition-colors flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
            >
              {isScanningReceipt ? (
                <>
                  <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  <span>Membaca Struk...</span>
                </>
              ) : (
                <>
                  <Camera size={16} className="text-[#B8D978]" />
                  <span>Scan Struk</span>
                </>
              )}
            </button>

            <button
              type="submit"
              disabled={isBusy || !aiInput.trim() || accounts.length === 0}
              className="flex-1 sm:flex-none min-h-[44px] px-5 py-2.5 bg-[#B8D978] hover:bg-[#a8cc64] disabled:opacity-50 text-[#123C32] text-sm font-bold rounded-lg transition-colors flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
            >
              {isAiProcessing ? (
                <>
                  <span className="w-4 h-4 border-2 border-[#123C32] border-t-transparent rounded-full animate-spin" />
                  <span>Memproses...</span>
                </>
              ) : (
                <span>Proses</span>
              )}
            </button>
          </div>
        </form>

        {aiFeedback && (
          <div
            role="status"
            className={`mt-3 p-4 rounded-lg text-sm leading-relaxed border ${
              aiFeedback.type === "error"
                ? "bg-[#FCE8E8] text-[#991B1B] border-[#991B1B]/30 font-medium"
                : "bg-white text-[#252B28] border-[#DCE1DC]"
            }`}
          >
            {aiFeedback.type === "error" ? (
              aiFeedback.text
            ) : (
              <div dangerouslySetInnerHTML={{ __html: aiFeedback.text }} />
            )}
          </div>
        )}
      </section>

      <section
        aria-label="Filter Transaksi"
        className="bg-white p-4 rounded-xl border border-[#DCE1DC]"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="relative lg:col-span-2">
            <Search
              size={16}
              className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#4A5450]"
            />
            <input
              type="text"
              aria-label="Cari deskripsi, kategori, atau akun"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari deskripsi, kategori, atau akun..."
              className="w-full min-h-[44px] pl-10 pr-3 py-2 text-sm border border-[#DCE1DC] rounded-lg bg-[#F7F8F5] text-[#252B28] placeholder:text-[#4A5450]"
            />
          </div>

          <div>
            <select
              aria-label="Filter berdasarkan jenis transaksi"
              value={filterType}
              onChange={(e) => setFilterType(e.target.value)}
              className="w-full min-h-[44px] px-3 py-2 text-sm border border-[#DCE1DC] rounded-lg bg-white text-[#252B28]"
            >
              <option value="all">Semua Jenis Mutasi</option>
              <option value="income">Pemasukan (+)</option>
              <option value="expense">Pengeluaran (-)</option>
              <option value="transfer">Transfer Antar Akun (⇄)</option>
            </select>
          </div>

          <div>
            <select
              aria-label="Filter berdasarkan kategori"
              value={filterCategory}
              onChange={(e) => setFilterCategory(e.target.value)}
              className="w-full min-h-[44px] px-3 py-2 text-sm border border-[#DCE1DC] rounded-lg bg-white text-[#252B28]"
            >
              <option value="all">Semua Kategori</option>
              {categories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name} ({cat.type === "income" ? "Masuk" : "Keluar"})
                </option>
              ))}
            </select>
          </div>

          <div>
            <button
              type="button"
              onClick={() => {
                setSearchQuery("");
                setFilterType("all");
                setFilterCategory("all");
                setStartDate("");
                setEndDate("");
              }}
              className="w-full min-h-[44px] px-3 py-2 text-xs font-semibold text-[#252B28] bg-[#EEF1EC] hover:bg-[#DCE1DC] rounded-lg transition-colors cursor-pointer"
            >
              Atur Ulang Filter
            </button>
          </div>
        </div>
      </section>

      <section
        aria-label="Daftar Riwayat Transaksi"
        className="bg-white rounded-xl border border-[#DCE1DC] overflow-hidden"
      >
        {filteredTransactions.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm font-medium text-[#4A5450]">
              Belum ada catatan transaksi pada bulan {currentPeriodLabel} yang
              sesuai dengan filter saat ini.
            </p>
          </div>
        ) : (
          <>
            <div className="md:hidden divide-y divide-[#DCE1DC]">
              {filteredTransactions.map((tx) => (
                <div key={tx.id} className="p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-semibold text-sm text-[#252B28] break-words">
                        {tx.description ||
                          (tx.type === "transfer"
                            ? "Transfer Antar Akun"
                            : "Tanpa Deskripsi")}
                      </p>
                      <p className="text-xs text-[#4A5450] mt-0.5">
                        {formatDateID(tx.transaction_date)}
                      </p>
                    </div>
                    <span
                      className={`text-sm font-bold font-num shrink-0 ${getAmountClass(
                        tx.type
                      )}`}
                    >
                      {getAmountPrefix(tx.type)}
                      {formatRupiah(Number(tx.amount))}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-1">
                    <div className="flex flex-wrap items-center gap-1.5 text-xs">
                      <span
                        className={`px-2 py-0.5 rounded-md font-medium ${
                          tx.type === "transfer"
                            ? "bg-[#DBEAFE] text-[#1D4ED8]"
                            : "bg-[#EEF1EC] text-[#252B28]"
                        }`}
                      >
                        {tx.type === "transfer"
                          ? "Transfer"
                          : tx.categories?.name || "Lainnya"}
                      </span>
                      <span className="px-2 py-0.5 rounded-md border border-[#DCE1DC] text-[#4A5450]">
                        {renderAccountCell(tx)}
                      </span>
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        aria-label="Lihat Detail Transaksi"
                        onClick={() => setDetailTx(tx)}
                        className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center text-[#4A5450] hover:text-[#123C32] hover:bg-[#EEF1EC] rounded-lg"
                      >
                        <Eye size={16} />
                      </button>
                      <button
                        type="button"
                        aria-label="Ubah Transaksi"
                        onClick={() => openEditModal(tx)}
                        className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center text-[#4A5450] hover:text-[#123C32] hover:bg-[#EEF1EC] rounded-lg"
                      >
                        <Pencil size={16} />
                      </button>
                      <button
                        type="button"
                        aria-label="Hapus Transaksi"
                        onClick={() => handleDelete(tx)}
                        className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center text-[#991B1B] hover:bg-[#FCE8E8] rounded-lg"
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#DCE1DC] bg-[#EEF1EC] text-xs font-bold text-[#252B28] uppercase tracking-wider">
                    <th className="py-3.5 px-4">Tanggal</th>
                    <th className="py-3.5 px-4">Rincian & Kategori</th>
                    <th className="py-3.5 px-4">Akun Kas</th>
                    <th className="py-3.5 px-4 text-right">Nominal (Rp)</th>
                    <th className="py-3.5 px-4 text-center">Tindakan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DCE1DC] text-sm">
                  {filteredTransactions.map((tx) => (
                    <tr
                      key={tx.id}
                      className="hover:bg-[#F7F8F5] transition-colors"
                    >
                      <td className="py-3.5 px-4 whitespace-nowrap text-[#4A5450] font-num">
                        {formatDateID(tx.transaction_date)}
                      </td>
                      <td className="py-3.5 px-4">
                        <p className="font-semibold text-[#252B28]">
                          {tx.description ||
                            (tx.type === "transfer"
                              ? "Transfer Antar Akun"
                              : "Tanpa Deskripsi")}
                        </p>
                        <span
                          className={`inline-block text-xs ${
                            tx.type === "transfer"
                              ? "text-[#1D4ED8] font-medium"
                              : "text-[#4A5450]"
                          }`}
                        >
                          {tx.type === "transfer"
                            ? "Transfer Antar Akun"
                            : tx.categories?.name || "Lainnya"}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span className="px-2.5 py-1 bg-[#EEF1EC] text-[#252B28] rounded-md text-xs font-semibold">
                          {renderAccountCell(tx)}
                        </span>
                      </td>
                      <td
                        className={`py-3.5 px-4 whitespace-nowrap text-right font-bold font-num ${getAmountClass(
                          tx.type
                        )}`}
                      >
                        {getAmountPrefix(tx.type)}
                        {formatRupiah(Number(tx.amount))}
                      </td>
                      <td className="py-2 px-4 whitespace-nowrap text-center">
                        <div className="flex items-center justify-center gap-1">
                          <button
                            type="button"
                            aria-label="Lihat Detail Transaksi"
                            onClick={() => setDetailTx(tx)}
                            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center text-[#4A5450] hover:text-[#123C32] hover:bg-[#EEF1EC] rounded-lg transition-colors cursor-pointer"
                          >
                            <Eye size={16} />
                          </button>
                          <button
                            type="button"
                            aria-label="Ubah Transaksi"
                            onClick={() => openEditModal(tx)}
                            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center text-[#4A5450] hover:text-[#123C32] hover:bg-[#EEF1EC] rounded-lg transition-colors cursor-pointer"
                          >
                            <Pencil size={16} />
                          </button>
                          <button
                            type="button"
                            aria-label="Hapus Transaksi"
                            onClick={() => handleDelete(tx)}
                            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center text-[#991B1B] hover:bg-[#FCE8E8] rounded-lg transition-colors cursor-pointer"
                          >
                            <Trash2 size={16} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      {isFormOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-form-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
        >
          <div className="bg-white rounded-xl max-w-md w-full p-6 border border-[#DCE1DC] max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4 pb-3 border-b border-[#DCE1DC]">
              <h3
                id="modal-form-title"
                className="text-lg font-bold text-[#252B28]"
              >
                {editingTx
                  ? "Ubah Catatan Transaksi"
                  : draftTx
                  ? draftTx.source === "receipt"
                    ? "Konfirmasi Hasil Scan Struk"
                    : "Konfirmasi Hasil Input AI"
                  : "Catat Transaksi Baru"}
              </h3>
              <button
                type="button"
                aria-label="Tutup Dialog"
                onClick={closeFormModal}
                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center text-[#4A5450] hover:text-[#252B28] rounded-lg cursor-pointer"
              >
                <X size={20} />
              </button>
            </div>

            {draftTx && (
              <div className="mb-4 p-3 rounded-lg bg-[#E3EDE9] border border-[#123C32]/25 text-xs text-[#123C32] font-medium">
                Periksa kembali nominal, akun kas, kategori, dan tanggal hasil
                pembacaan AI. Kamu bisa langsung mengeditnya sebelum disimpan.
              </div>
            )}

            <form
              key={formKey}
              action={handleFormSubmit}
              className="space-y-4"
            >
              {editingTx && (
                <input type="hidden" name="id" value={editingTx.id} />
              )}

              <div>
                <label className="block text-xs font-bold text-[#252B28] uppercase mb-1.5">
                  Jenis Mutasi
                </label>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setFormType("expense")}
                    className={`min-h-[44px] py-2 px-2 rounded-lg text-xs sm:text-sm font-semibold border cursor-pointer ${
                      formType === "expense"
                        ? "bg-[#FCE8E8] border-[#991B1B] text-[#991B1B]"
                        : "border-[#DCE1DC] text-[#4A5450]"
                    }`}
                  >
                    Keluar (-)
                  </button>
                  <button
                    type="button"
                    onClick={() => setFormType("income")}
                    className={`min-h-[44px] py-2 px-2 rounded-lg text-xs sm:text-sm font-semibold border cursor-pointer ${
                      formType === "income"
                        ? "bg-[#E3EDE9] border-[#123C32] text-[#123C32]"
                        : "border-[#DCE1DC] text-[#4A5450]"
                    }`}
                  >
                    Masuk (+)
                  </button>
                  <button
                    type="button"
                    disabled={accounts.length < 2}
                    onClick={() => {
                      setFormType("transfer");
                      if (
                        !selectedToAccountId ||
                        selectedToAccountId === selectedAccountId
                      ) {
                        const alt =
                          accounts.find((a) => a.id !== selectedAccountId)
                            ?.id || "";
                        setSelectedToAccountId(alt);
                      }
                    }}
                    title={
                      accounts.length < 2
                        ? "Minimal butuh 2 akun kas untuk transfer"
                        : "Transfer antar akun"
                    }
                    className={`min-h-[44px] py-2 px-2 rounded-lg text-xs sm:text-sm font-semibold border inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                      formType === "transfer"
                        ? "bg-[#DBEAFE] border-[#1D4ED8] text-[#1D4ED8]"
                        : "border-[#DCE1DC] text-[#4A5450]"
                    }`}
                  >
                    <ArrowLeftRight size={14} />
                    <span>Transfer</span>
                  </button>
                </div>
                <input type="hidden" name="type" value={formType} />
              </div>

              <div>
                <label
                  htmlFor="tx-amount"
                  className="block text-xs font-bold text-[#252B28] uppercase mb-1"
                >
                  Nominal (Rp)
                </label>
                <input
                  id="tx-amount"
                  type="number"
                  name="amount"
                  min={1}
                  step="any"
                  required
                  defaultValue={
                    activeDefaults ? Number(activeDefaults.amount) : ""
                  }
                  placeholder="Contoh: 25000"
                  className="w-full min-h-[44px] px-3 py-2 text-sm border border-[#DCE1DC] rounded-lg font-num"
                />
              </div>

              {formType === "transfer" ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="tx-account"
                      className="block text-xs font-bold text-[#252B28] uppercase mb-1"
                    >
                      Dari Akun
                    </label>
                    <select
                      id="tx-account"
                      name="account_id"
                      required
                      value={selectedAccountId}
                      onChange={(e) =>
                        handleSourceAccountChange(e.target.value)
                      }
                      className="w-full min-h-[44px] px-3 py-2 text-sm border border-[#DCE1DC] rounded-lg bg-white"
                    >
                      {accounts.map((acc) => (
                        <option key={acc.id} value={acc.id}>
                          {acc.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="tx-to-account"
                      className="block text-xs font-bold text-[#252B28] uppercase mb-1"
                    >
                      Ke Akun Tujuan
                    </label>
                    <select
                      id="tx-to-account"
                      name="to_account_id"
                      required
                      value={selectedToAccountId}
                      onChange={(e) => setSelectedToAccountId(e.target.value)}
                      className="w-full min-h-[44px] px-3 py-2 text-sm border border-[#DCE1DC] rounded-lg bg-white"
                    >
                      {accounts
                        .filter((acc) => acc.id !== selectedAccountId)
                        .map((acc) => (
                          <option key={acc.id} value={acc.id}>
                            {acc.name}
                          </option>
                        ))}
                    </select>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="tx-account"
                      className="block text-xs font-bold text-[#252B28] uppercase mb-1"
                    >
                      Akun Kas
                    </label>
                    <select
                      id="tx-account"
                      name="account_id"
                      required
                      value={selectedAccountId}
                      onChange={(e) => setSelectedAccountId(e.target.value)}
                      className="w-full min-h-[44px] px-3 py-2 text-sm border border-[#DCE1DC] rounded-lg bg-white"
                    >
                      {accounts.map((acc) => (
                        <option key={acc.id} value={acc.id}>
                          {acc.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="tx-category"
                      className="block text-xs font-bold text-[#252B28] uppercase mb-1"
                    >
                      Kategori
                    </label>
                    {availableCategories.length === 0 ? (
                      <div className="min-h-[44px] px-3 py-2 text-xs border border-[#991B1B]/30 bg-[#FCE8E8] text-[#991B1B] rounded-lg flex items-center justify-between gap-2">
                        <span>
                          Belum ada kategori{" "}
                          {formType === "income" ? "Pemasukan" : "Pengeluaran"}.
                        </span>
                        <Link
                          href="/categories"
                          onClick={closeFormModal}
                          className="font-bold underline shrink-0"
                        >
                          Buat
                        </Link>
                      </div>
                    ) : (
                      <select
                        key={formType}
                        id="tx-category"
                        name="category_id"
                        required
                        defaultValue={
                          activeDefaults?.category_id &&
                          availableCategories.some(
                            (c) => c.id === activeDefaults.category_id
                          )
                            ? activeDefaults.category_id
                            : availableCategories[0]?.id || ""
                        }
                        className="w-full min-h-[44px] px-3 py-2 text-sm border border-[#DCE1DC] rounded-lg bg-white"
                      >
                        {availableCategories.map((cat) => (
                          <option key={cat.id} value={cat.id}>
                            {cat.name}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                </div>
              )}

              <div>
                <label
                  htmlFor="tx-date"
                  className="block text-xs font-bold text-[#252B28] uppercase mb-1"
                >
                  Tanggal Transaksi
                </label>
                <input
                  id="tx-date"
                  type="date"
                  name="transaction_date"
                  required
                  defaultValue={activeDefaults?.transaction_date || todayStr}
                  className="w-full min-h-[44px] px-3 py-2 text-sm border border-[#DCE1DC] rounded-lg font-num"
                />
              </div>

              <div>
                <label
                  htmlFor="tx-desc"
                  className="block text-xs font-bold text-[#252B28] uppercase mb-1"
                >
                  Keterangan / Catatan
                </label>
                <input
                  id="tx-desc"
                  type="text"
                  name="description"
                  defaultValue={activeDefaults?.description || ""}
                  placeholder={
                    formType === "transfer"
                      ? "Contoh: Top up GoPay dari BCA"
                      : "Contoh: Makan siang kantin kampus"
                  }
                  className="w-full min-h-[44px] px-3 py-2 text-sm border border-[#DCE1DC] rounded-lg"
                />
              </div>

              {errorMsg && (
                <div
                  role="alert"
                  className="p-3 bg-[#FCE8E8] text-[#991B1B] text-xs font-semibold rounded-lg"
                >
                  {errorMsg}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-3 border-t border-[#DCE1DC]">
                <button
                  type="button"
                  onClick={closeFormModal}
                  className="min-h-[44px] px-4 py-2 text-sm font-semibold text-[#252B28] bg-[#EEF1EC] hover:bg-[#DCE1DC] rounded-lg cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={
                    isSubmitting ||
                    (formType !== "transfer" &&
                      availableCategories.length === 0)
                  }
                  className="min-h-[44px] px-5 py-2 text-sm font-semibold bg-[#123C32] text-white rounded-lg hover:bg-[#0D2B24] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {isSubmitting
                    ? "Menyimpan..."
                    : draftTx
                    ? "Konfirmasi & Simpan"
                    : "Simpan Transaksi"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {detailTx && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-detail-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
        >
          <div className="bg-white rounded-xl max-w-sm w-full p-6 border border-[#DCE1DC]">
            <div className="flex items-center justify-between mb-4 pb-3 border-b border-[#DCE1DC]">
              <h3
                id="modal-detail-title"
                className="text-base font-bold text-[#252B28]"
              >
                Rincian Bukti Pencatatan
              </h3>
              <button
                type="button"
                aria-label="Tutup Rincian"
                onClick={() => setDetailTx(null)}
                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center text-[#4A5450] hover:text-[#252B28] rounded-lg cursor-pointer"
              >
                <X size={20} />
              </button>
            </div>
            <div className="space-y-3 text-sm">
              <div className="p-4 rounded-lg bg-[#EEF1EC] text-center mb-4">
                <span className="text-xs uppercase font-bold text-[#4A5450] block mb-1">
                  {detailTx.type === "income"
                    ? "Mutasi Masuk"
                    : detailTx.type === "transfer"
                    ? "Transfer Antar Akun"
                    : "Mutasi Keluar"}
                </span>
                <span
                  className={`text-2xl font-bold font-num ${getAmountClass(
                    detailTx.type
                  )}`}
                >
                  {getAmountPrefix(detailTx.type)}
                  {formatRupiah(Number(detailTx.amount))}
                </span>
              </div>
              <div className="flex justify-between py-2 border-b border-[#DCE1DC]">
                <span className="text-[#4A5450]">Tanggal</span>
                <span className="font-semibold text-[#252B28] font-num">
                  {formatDateID(detailTx.transaction_date, "dd MMMM yyyy")}
                </span>
              </div>
              <div className="flex justify-between py-2 border-b border-[#DCE1DC]">
                <span className="text-[#4A5450]">
                  {detailTx.type === "transfer" ? "Alur Akun" : "Akun Kas"}
                </span>
                <span className="font-semibold text-[#252B28]">
                  {renderAccountCell(detailTx)}
                </span>
              </div>
              <div className="flex justify-between py-2 border-b border-[#DCE1DC]">
                <span className="text-[#4A5450]">Kategori</span>
                <span className="font-semibold text-[#252B28]">
                  {detailTx.type === "transfer"
                    ? "Transfer Antar Akun"
                    : detailTx.categories?.name || "-"}
                </span>
              </div>
              <div className="py-2">
                <span className="text-[#4A5450] block mb-1">Catatan</span>
                <p className="font-medium text-[#252B28] bg-[#F7F8F5] p-3 rounded-lg border border-[#DCE1DC]">
                  {detailTx.description || "Tidak ada catatan deskripsi."}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setDetailTx(null)}
              className="mt-5 w-full min-h-[44px] py-2 bg-[#123C32] text-white text-sm font-semibold rounded-lg cursor-pointer"
            >
              Tutup Rincian
            </button>
          </div>
        </div>
      )}
    </div>
  );
}