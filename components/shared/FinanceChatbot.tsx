"use client";

import { useState, useRef, useEffect } from "react";
import { MessageCircle, X, Send, Bot, Trash2 } from "lucide-react";
import { chatWithFinanceAI } from "@/app/(dashboard)/transactions/ai-actions";

interface ChatMsg {
  role: "user" | "model";
  text: string;
}

const QUICK_PROMPTS = [
  "Berapa total saldoku sekarang?",
  "Evaluasi pengeluaranku bulan ini",
  "Kasih tips hemat sampai akhir bulan",
];

export default function FinanceChatbot() {
  const [isOpen, setIsOpen] = useState(false);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [messages, setMessages] = useState<ChatMsg[]>([
    {
      role: "model",
      text: "Halo! Aku FinBot, asisten buku kasmu. Mau cek saldo, evaluasi pengeluaran bulan ini, atau diskusi budget harian?",
    },
  ]);

  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isOpen]);

  useEffect(() => {
    function handleKey(e: KeyboardEvent) {
      if (e.key === "Escape") setIsOpen(false);
    }
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, []);

  async function sendMessage(textToSend: string) {
    const trimmed = textToSend.trim();
    if (!trimmed || isLoading) return;

    const updatedMessages: ChatMsg[] = [
      ...messages,
      { role: "user", text: trimmed },
    ];
    setMessages(updatedMessages);
    setInput("");
    setIsLoading(true);

    // Filter pesan sapaan awal agar riwayat yang dikirim ke Gemini selalu dimulai dari role "user"
    const historyForApi = updatedMessages.filter(
      (msg, idx) => !(idx === 0 && msg.role === "model")
    );

    const res = await chatWithFinanceAI(historyForApi);

    if (res.error) {
      setMessages((prev) => [
        ...prev,
        { role: "model", text: `Maaf, terjadi kendala: ${res.error}` },
      ]);
    } else if (res.reply) {
      setMessages((prev) => [...prev, { role: "model", text: res.reply! }]);
    }

    setIsLoading(false);
  }

  function handleReset() {
    setMessages([
      {
        role: "model",
        text: "Obrolan direset. Ada yang bisa aku bantu soal keuanganmu hari ini?",
      },
    ]);
  }

  return (
    <>
      {/* Tombol Mengambang */}
      {!isOpen && (
        <button
          type="button"
          onClick={() => setIsOpen(true)}
          aria-label="Buka Chatbot AI Keuangan"
          className="fixed bottom-20 md:bottom-6 right-4 md:right-6 z-40 flex items-center gap-2 bg-[#123C32] hover:bg-[#0D2B24] text-white px-4 py-3 rounded-full shadow-lg border border-[#B8D978]/40 transition-transform active:scale-95 cursor-pointer"
        >
          <MessageCircle size={20} className="text-[#B8D978]" />
          <span className="text-sm font-bold hidden sm:inline">Tanya FinBot</span>
        </button>
      )}

      {/* Jendela Chat */}
      {isOpen && (
        <div
          role="dialog"
          aria-label="Chatbot Asisten Keuangan"
          className="fixed bottom-20 md:bottom-6 right-4 md:right-6 z-50 w-[calc(100vw-2rem)] sm:w-96 h-[500px] max-h-[75vh] bg-white rounded-2xl shadow-2xl border border-[#DCE1DC] flex flex-col overflow-hidden"
        >
          {/* Header */}
          <div className="bg-[#123C32] text-white px-4 py-3 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-full bg-[#B8D978] text-[#123C32] flex items-center justify-center">
                <Bot size={18} />
              </div>
              <div>
                <h3 className="text-sm font-bold leading-tight">FinBot AI</h3>
                <p className="text-[11px] text-[#E3EDE9]">
                  Asisten Buku Kas Real-Time
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={handleReset}
                title="Bersihkan Obrolan"
                className="p-2 text-[#E3EDE9] hover:text-white rounded-lg cursor-pointer"
              >
                <Trash2 size={16} />
              </button>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                aria-label="Tutup Chatbot"
                className="p-2 text-[#E3EDE9] hover:text-white rounded-lg cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>
          </div>

          {/* Daftar Pesan */}
          <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-[#F7F8F5]">
            {messages.map((msg, idx) => (
              <div
                key={idx}
                className={`flex ${
                  msg.role === "user" ? "justify-end" : "justify-start"
                }`}
              >
                <div
                  className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm whitespace-pre-wrap leading-relaxed ${
                    msg.role === "user"
                      ? "bg-[#123C32] text-white rounded-br-sm"
                      : "bg-white text-[#252B28] border border-[#DCE1DC] rounded-bl-sm"
                  }`}
                >
                  {msg.text}
                </div>
              </div>
            ))}

            {isLoading && (
              <div className="flex justify-start">
                <div className="bg-white border border-[#DCE1DC] rounded-2xl rounded-bl-sm px-4 py-2.5 text-xs text-[#4A5450] flex items-center gap-2">
                  <span className="w-3 h-3 border-2 border-[#123C32] border-t-transparent rounded-full animate-spin" />
                  FinBot sedang menghitung...
                </div>
              </div>
            )}
            <div ref={bottomRef} />
          </div>

          {/* Pilihan Pertanyaan Cepat */}
          {messages.length <= 2 && (
            <div className="px-3 py-2 bg-white border-t border-[#DCE1DC] flex gap-1.5 overflow-x-auto">
              {QUICK_PROMPTS.map((q) => (
                <button
                  key={q}
                  type="button"
                  disabled={isLoading}
                  onClick={() => sendMessage(q)}
                  className="text-[11px] font-medium whitespace-nowrap px-2.5 py-1.5 rounded-full bg-[#EEF1EC] hover:bg-[#DCE1DC] text-[#123C32] transition-colors cursor-pointer"
                >
                  {q}
                </button>
              ))}
            </div>
          )}

          {/* Form Input */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendMessage(input);
            }}
            className="p-3 bg-white border-t border-[#DCE1DC] flex items-center gap-2"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              disabled={isLoading}
              placeholder="Tanya soal saldo atau budget..."
              className="flex-1 min-h-[40px] px-3 py-2 text-sm bg-[#F7F8F5] border border-[#DCE1DC] rounded-xl text-[#252B28] focus:outline-none focus:border-[#123C32]"
            />
            <button
              type="submit"
              disabled={isLoading || !input.trim()}
              aria-label="Kirim Pesan"
              className="min-h-[40px] min-w-[40px] bg-[#123C32] hover:bg-[#0D2B24] disabled:opacity-40 text-[#B8D978] rounded-xl inline-flex items-center justify-center transition-colors cursor-pointer"
            >
              <Send size={16} />
            </button>
          </form>
        </div>
      )}
    </>
  );
}