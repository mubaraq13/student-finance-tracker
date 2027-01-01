"use client";

import { useEffect, useState } from "react";
import { ArrowDownToLine, Landmark, Trash2, X } from "lucide-react";
import { formatDateID, formatRupiah } from "@/lib/utils";
import {
  deleteSavingsWithdrawal,
  withdrawFromSavings,
} from "@/app/(dashboard)/dashboard/savings-actions";

export interface SavingsSummaryData {
  previous_months_surplus: number;
  withdrawn_this_month: number;
  available_savings: number;
}

export interface SavingsWithdrawalItem {
  id: string;
  account_id: string;
  account_name: string;
  amount: number;
  withdrawal_date: string;
  description: string;
}

interface TargetAccountOption {
  id: string;
  name: string;
}

interface SavingsWithdrawCardProps {
  savings: SavingsSummaryData;
  accounts: TargetAccountOption[];
  recentWithdrawals?: SavingsWithdrawalItem[];
  periodLabel: string;
}

export default function SavingsWithdrawCard({
  savings,
  accounts,
  recentWithdrawals = [],
  periodLabel,
}: SavingsWithdrawCardProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [amountInput, setAmountInput] = useState("");
  const [selectedAccountId, setSelectedAccountId] = useState(
    accounts[0]?.id || ""
  );
  const [descriptionInput, setDescriptionInput] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const available = Math.max(0, Number(savings.available_savings) || 0);
  const canWithdraw = available > 0 && accounts.length > 0;

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setIsOpen(false);
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  function openModal() {
    setSelectedAccountId(accounts[0]?.id || "");
    setAmountInput("");
    setDescriptionInput("");
    setErrorMsg(null);
    setIsOpen(true);
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setIsSubmitting(true);
    setErrorMsg(null);

    const formData = new FormData();
    formData.set("account_id", selectedAccountId);
    formData.set("amount", amountInput);
    formData.set("description", descriptionInput);

    const res = await withdrawFromSavings(formData);
    setIsSubmitting(false);

    if (res?.error) {
      setErrorMsg(res.error);
    } else {
      setIsOpen(false);
      setStatusMsg(res?.message || "Dana berhasil ditarik ke bulan ini.");
      setTimeout(() => setStatusMsg(null), 5000);
    }
  }

  async function handleCancelWithdrawal(item: SavingsWithdrawalItem) {
    if (
      !confirm(
        `Batalkan penarikan ${formatRupiah(item.amount)} ke akun ${
          item.account_name
        } dan kembalikan ke Tabungan Sisa?`
      )
    ) {
      return;
    }

    setDeletingId(item.id);
    setErrorMsg(null);
    const res = await deleteSavingsWithdrawal(item.id);
    setDeletingId(null);

    if (res?.error) {
      setErrorMsg(res.error);
    } else {
      setStatusMsg("Penarikan dibatalkan dan dikembalikan ke Tabungan Sisa.");
      setTimeout(() => setStatusMsg(null), 5000);
    }
  }

  return (
    <>
      <section className="bg-white rounded-xl border border-[#DCE1DC] p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-[#E3EDE9] text-[#123C32] text-xs font-bold">
                <Landmark size={13} />
                Tabungan Sisa (Bulan Lalu)
              </span>
              <span className="text-[11px] font-medium text-[#4A5450]">
                Terpisah dari saldo {periodLabel}
              </span>
            </div>

            <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 pt-1">
              <p
                className={`text-2xl font-bold font-num ${
                  savings.available_savings < 0
                    ? "text-[#991B1B]"
                    : "text-[#123C32]"
                }`}
              >
                {formatRupiah(savings.available_savings)}
              </p>
              <p className="text-xs text-[#4A5450]">
                Total sisa sebelum bulan ini:{" "}
                <strong className="font-num text-[#252B28]">
                  {formatRupiah(savings.previous_months_surplus)}
                </strong>
                {savings.withdrawn_this_month > 0 && (
                  <>
                    {" "}
                    · Ditarik bulan ini:{" "}
                    <strong className="font-num text-[#1D4ED8]">
                      {formatRupiah(savings.withdrawn_this_month)}
                    </strong>
                  </>
                )}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={openModal}
            disabled={!canWithdraw}
            title={
              accounts.length === 0
                ? "Buat minimal 1 akun kas terlebih dahulu"
                : available <= 0
                ? "Belum ada dana sisa yang tersedia"
                : "Pindahkan sebagian dana sisa ke akun bulan ini"
            }
            className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2.5 bg-[#123C32] hover:bg-[#0D2B24] disabled:opacity-45 disabled:cursor-not-allowed text-white text-sm font-semibold rounded-lg transition-colors cursor-pointer shrink-0"
          >
            <ArrowDownToLine size={16} className="text-[#B8D978]" />
            <span>Tarik ke Bulan Ini</span>
          </button>
        </div>

        {statusMsg && (
          <div className="p-3 rounded-lg bg-[#E3EDE9] border border-[#123C32]/25 text-xs font-semibold text-[#123C32]">
            {statusMsg}
          </div>
        )}

        {errorMsg && !isOpen && (
          <div className="p-3 rounded-lg bg-[#FCE8E8] border border-[#991B1B]/25 text-xs font-semibold text-[#991B1B]">
            {errorMsg}
          </div>
        )}

        {recentWithdrawals.length > 0 && (
          <div className="pt-3 border-t border-[#DCE1DC]">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#4A5450] mb-2">
              Riwayat Penarikan Sisa ({periodLabel})
            </p>
            <div className="divide-y divide-[#DCE1DC] border border-[#DCE1DC] rounded-lg overflow-hidden">
              {recentWithdrawals.map((item) => (
                <div
                  key={item.id}
                  className="px-3.5 py-2.5 bg-[#F7F8F5] flex items-center justify-between gap-3 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-[#252B28] truncate">
                      {item.description}
                    </p>
                    <p className="text-[#4A5450]">
                      {formatDateID(item.withdrawal_date)} · Masuk ke{" "}
                      <strong>{item.account_name}</strong>
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="font-bold font-num text-[#1D4ED8]">
                      +{formatRupiah(item.amount)}
                    </span>
                    <button
                      type="button"
                      disabled={deletingId === item.id}
                      onClick={() => handleCancelWithdrawal(item)}
                      aria-label="Batalkan penarikan"
                      title="Batalkan penarikan ini"
                      className="p-1.5 text-[#991B1B] hover:bg-[#FCE8E8] rounded-md cursor-pointer disabled:opacity-40"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {isOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-withdraw-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
        >
          <div className="bg-white rounded-xl max-w-md w-full p-6 border border-[#DCE1DC]">
            <div className="flex items-center justify-between mb-4 pb-3 border-b border-[#DCE1DC]">
              <h3
                id="modal-withdraw-title"
                className="text-lg font-bold text-[#252B28]"
              >
                Tarik dari Tabungan Sisa
              </h3>
              <button
                type="button"
                aria-label="Tutup Dialog"
                onClick={() => setIsOpen(false)}
                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center text-[#4A5450] hover:text-[#252B28] rounded-lg cursor-pointer"
              >
                <X size={20} />
              </button>
            </div>

            <div className="mb-4 p-3.5 rounded-lg bg-[#E3EDE9] border border-[#123C32]/20 flex items-center justify-between">
              <span className="text-xs font-semibold text-[#123C32]">
                Tabungan Sisa Tersedia
              </span>
              <span className="text-base font-bold font-num text-[#123C32]">
                {formatRupiah(available)}
              </span>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="withdraw-account"
                  className="block text-xs font-bold text-[#252B28] uppercase mb-1"
                >
                  Masuk ke Akun Kas (Bulan Ini)
                </label>
                <select
                  id="withdraw-account"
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
                <div className="flex items-center justify-between mb-1">
                  <label
                    htmlFor="withdraw-amount"
                    className="block text-xs font-bold text-[#252B28] uppercase"
                  >
                    Nominal Penarikan (Rp)
                  </label>
                  <button
                    type="button"
                    onClick={() => setAmountInput(String(available))}
                    className="text-[11px] font-bold text-[#123C32] hover:underline cursor-pointer"
                  >
                    Tarik Semua
                  </button>
                </div>
                <input
                  id="withdraw-amount"
                  type="number"
                  min={1}
                  max={available}
                  step="any"
                  required
                  value={amountInput}
                  onChange={(e) => setAmountInput(e.target.value)}
                  placeholder="Contoh: 200000"
                  className="w-full min-h-[44px] px-3 py-2 text-sm border border-[#DCE1DC] rounded-lg font-num"
                />
              </div>

              <div>
                <label
                  htmlFor="withdraw-desc"
                  className="block text-xs font-bold text-[#252B28] uppercase mb-1"
                >
                  Keterangan (Opsional)
                </label>
                <input
                  id="withdraw-desc"
                  type="text"
                  value={descriptionInput}
                  onChange={(e) => setDescriptionInput(e.target.value)}
                  placeholder="Contoh: Tambahan dana darurat bulan ini"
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
                  onClick={() => setIsOpen(false)}
                  className="min-h-[44px] px-4 py-2 text-sm font-semibold text-[#252B28] bg-[#EEF1EC] hover:bg-[#DCE1DC] rounded-lg cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="min-h-[44px] px-5 py-2 text-sm font-semibold bg-[#123C32] text-white rounded-lg hover:bg-[#0D2B24] cursor-pointer disabled:opacity-50"
                >
                  {isSubmitting ? "Memproses..." : "Konfirmasi Tarik Dana"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}