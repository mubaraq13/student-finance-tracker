"use client";

import { useEffect, useRef, useState } from "react";
import { chatWithFinanceAI } from "@/app/(dashboard)/transactions/ai-actions";

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
}

const QUICK_PROMPTS = [
  "Berapa sisa saldo aktif saya saat ini?",
  "Pos apa yang paling besar pengeluarannya bulan ini?",
  "Bantu evaluasi arus kas bulan ini.",
];

export default function FinanceChatbot() {
  const [isOpen, setIsOpen] = useState(false);
  const [input, setInput] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);

  const launcherRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;

    inputRef.current?.focus();

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setIsOpen(false);
        launcherRef.current?.focus();
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen]);

  useEffect(() => {
    if (isOpen) {
      listEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages, isLoading, isOpen]);

  function closeDialog() {
    setIsOpen(false);
    launcherRef.current?.focus();
  }

  async function sendQuestion(rawText: string) {
    const trimmed = rawText.trim();
    if (!trimmed || isLoading) return;

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: "user",
      content: trimmed,
    };

    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setInput("");
    setErrorText(null);
    setIsLoading(true);

    try {
      const historyPayload = nextHistory.slice(-10).map((m) => ({
        role: m.role,
        content: m.content,
      }));

      const res = (await chatWithFinanceAI(historyPayload)) as {
        reply?: string;
        answer?: string;
        message?: string;
        error?: string;
      };

      if (res?.error) {
        setErrorText(res.error);
      } else {
        const replyText =
          res?.reply ||
          res?.answer ||
          res?.message ||
          "Tidak ada respons dari asisten kas.";
        setMessages((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            role: "assistant",
            content: replyText,
          },
        ]);
      }
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : "Gagal menghubungi asisten kas. Periksa koneksi lalu coba lagi.";
      setErrorText(msg);
    } finally {
      setIsLoading(false);
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    void sendQuestion(input);
  }

  function handleReset() {
    setMessages([]);
    setErrorText(null);
    inputRef.current?.focus();
  }

  return (
    <>
      {/* Tombol Pemicu Asisten Kas */}
      {!isOpen && (
        <button
          ref={launcherRef}
          type="button"
          onClick={() => setIsOpen(true)}
          aria-label="Buka Asisten Kas FinBot"
          aria-haspopup="dialog"
          aria-expanded={isOpen}
          style={{ boxShadow: "var(--shadow-popover)" }}
          className="theme-transition fixed bottom-20 right-4 lg:bottom-6 lg:right-6 z-40 inline-flex items-center gap-2.5 min-h-[48px] px-4 rounded-[14px] bg-[var(--color-primary)] hover:bg-[var(--color-primary-hover)] text-[var(--text-on-primary)] text-sm font-semibold"
        >
          <svg
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
          </svg>
          <span className="hidden sm:inline">Tanya FinBot</span>
        </button>
      )}

      {/* Dialog Asisten Kas (1 backdrop blur sesuai R-10 & DESIGN.md) */}
      {isOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-end sm:justify-end p-3 sm:p-6"
          style={{
            backgroundColor: "var(--glass-overlay)",
            backdropFilter: "blur(12px)",
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget) closeDialog();
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="finbot-dialog-title"
            style={{ boxShadow: "var(--shadow-modal)" }}
            className="w-full sm:w-[400px] max-h-[82vh] flex flex-col bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-[20px] overflow-hidden"
          >
            {/* Header Dialog */}
            <div className="px-5 py-4 border-b border-[var(--border-subtle)] flex items-center justify-between gap-2">
              <div>
                <h2
                  id="finbot-dialog-title"
                  className="font-heading text-base font-bold text-[var(--text-primary)]"
                >
                  FinBot Asisten Kas
                </h2>
                <p className="text-xs text-[var(--text-secondary)]">
                  Tanya saldo, pengeluaran, atau catatan bulan ini.
                </p>
              </div>

              <div className="flex items-center gap-1">
                {messages.length > 0 && (
                  <button
                    type="button"
                    onClick={handleReset}
                    aria-label="Mulai obrolan baru"
                    className="theme-transition min-h-[44px] px-2.5 rounded-[10px] text-xs font-semibold text-[var(--text-secondary)] hover:bg-[var(--bg-surface-subtle)] hover:text-[var(--text-primary)]"
                  >
                    Reset
                  </button>
                )}
                <button
                  type="button"
                  onClick={closeDialog}
                  aria-label="Tutup jendela FinBot"
                  className="theme-transition inline-flex items-center justify-center min-h-[44px] min-w-[44px] rounded-[10px] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-subtle)] hover:text-[var(--text-primary)]"
                >
                  <svg
                    width="18"
                    height="18"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.75"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M18 6L6 18" />
                    <path d="M6 6l12 12" />
                  </svg>
                </button>
              </div>
            </div>

            {/* Area Pesan */}
            <div className="flex-1 overflow-y-auto p-4 space-y-3 min-h-[260px]">
              {messages.length === 0 ? (
                <div className="space-y-4 py-2">
                  <p className="text-sm text-[var(--text-secondary)]">
                    Pilih pertanyaan cepat di bawah atau tulis pertanyaanmu
                    sendiri berdasarkan data buku kas aktif.
                  </p>
                  <div className="space-y-2">
                    {QUICK_PROMPTS.map((prompt) => (
                      <button
                        key={prompt}
                        type="button"
                        onClick={() => void sendQuestion(prompt)}
                        className="theme-transition w-full text-left min-h-[44px] px-3.5 py-2.5 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-surface-subtle)] text-sm text-[var(--text-primary)] font-medium"
                      >
                        {prompt}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                messages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`flex ${
                      msg.role === "user" ? "justify-end" : "justify-start"
                    }`}
                  >
                    <div
                      className={`max-w-[85%] px-3.5 py-2.5 rounded-[14px] text-sm whitespace-pre-wrap leading-relaxed ${
                        msg.role === "user"
                          ? "bg-[var(--color-primary)] text-[var(--text-on-primary)]"
                          : "bg-[var(--bg-surface-subtle)] text-[var(--text-primary)] border border-[var(--border-subtle)]"
                      }`}
                    >
                      {msg.content}
                    </div>
                  </div>
                ))
              )}

              {isLoading && (
                <div
                  aria-live="polite"
                  className="inline-block px-3.5 py-2.5 rounded-[14px] bg-[var(--bg-surface-subtle)] border border-[var(--border-subtle)] text-sm text-[var(--text-secondary)]"
                >
                  Memeriksa data buku kas...
                </div>
              )}

              {errorText && (
                <div
                  role="alert"
                  className="p-3 rounded-[10px] border text-sm font-medium"
                  style={{
                    backgroundColor: "var(--status-deficit-soft)",
                    borderColor: "var(--status-deficit)",
                    color: "var(--status-deficit)",
                  }}
                >
                  {errorText}
                </div>
              )}

              <div ref={listEndRef} />
            </div>

            {/* Form Input */}
            <form
              onSubmit={handleSubmit}
              className="p-3 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] flex items-center gap-2"
            >
              <label htmlFor="finbot-question-input" className="sr-only">
                Tulis pertanyaan keuangan
              </label>
              <input
                ref={inputRef}
                id="finbot-question-input"
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                disabled={isLoading}
                placeholder="Tanya saldo atau pengeluaran..."
                className="flex-1 min-w-0 min-h-[44px] px-3.5 rounded-[6px] border border-[var(--border-interactive)] bg-[var(--bg-canvas)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] text-base sm:text-sm"
              />
              <button
                type="submit"
                disabled={isLoading || !input.trim()}
                className="theme-transition min-h-[44px] px-4 rounded-[10px] bg-[var(--color-accent)] hover:bg-[var(--color-accent-hover)] text-[var(--text-on-accent)] text-sm font-semibold shrink-0"
              >
                Kirim
              </button>
            </form>
          </div>
        </div>
      )}
    </>
  );
}