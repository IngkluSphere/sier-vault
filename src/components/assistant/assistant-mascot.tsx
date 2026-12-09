"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, Send, Sparkles, X } from "lucide-react";
import { cn } from "@/lib/utils/cn";

type Hit = {
  id: string;
  docNumber: string;
  title: string;
  href: string;
  snippet: string;
  snippetLocked: boolean;
};

type Message = {
  id: number;
  role: "user" | "assistant";
  text: string;
  hits?: Hit[];
  llmConfigured?: boolean;
  provider?: string | null;
};

const SUGGESTIONS = [
  "kontrak sewa lahan",
  "izin K3 ketenagakerjaan",
  "sertifikat tanah",
  "sop arsip fisik",
];

/**
 * Maskot arsip: kotak dokumen dengan lembar kertas menintip.
 * Warna mengikuti tema lewat variabel CSS (putih di mode gelap,
 * navy di mode terang) dan dianimasikan halus.
 */
function ArchiveMascot({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      className={cn("mascot-hover", className)}
      aria-hidden="true"
    >
      <ellipse
        className="mascot-shadow"
        cx="32"
        cy="57"
        rx="17"
        ry="3.4"
        fill="var(--mascot-shadow)"
      />

      <g className="mascot-bob">
        <g className="mascot-paper">
          <rect x="23" y="10" width="19" height="25" rx="3.5" fill="var(--mascot-paper)" />
          <rect x="27" y="16" width="11" height="2.2" rx="1.1" fill="var(--mascot-paper-line)" opacity="0.5" />
          <rect x="27" y="21" width="7" height="2.2" rx="1.1" fill="var(--mascot-paper-line)" opacity="0.3" />
        </g>

        <rect x="14" y="29" width="36" height="24.5" rx="6" fill="var(--mascot-box)" />
        <rect x="18" y="33.5" width="28" height="16" rx="4" fill="var(--mascot-panel)" opacity="0.5" />
        <rect x="11.5" y="24" width="41" height="9.5" rx="4.5" fill="var(--mascot-lid)" />
        <rect x="26" y="26.6" width="12" height="3.2" rx="1.6" fill="var(--mascot-panel)" />
        <rect x="13.4" y="25.4" width="15" height="1.3" rx="0.65" fill="#ffffff" opacity="0.22" />

        <g className="mascot-eyes">
          <circle cx="26" cy="40.5" r="2.5" fill="var(--mascot-eye)" />
          <circle cx="38" cy="40.5" r="2.5" fill="var(--mascot-eye)" />
        </g>
        <path
          d="M28.5 46c1.8 1.9 5.2 1.9 7 0"
          stroke="#2dd4bf"
          strokeWidth="2"
          strokeLinecap="round"
        />

        <g className="mascot-badge">
          <circle cx="49" cy="30.5" r="4.2" fill="#14b8a6" />
          <path
            d="M47.2 30.5l1.3 1.3 2.3-2.6"
            stroke="#ffffff"
            strokeWidth="1.3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </g>
      </g>
    </svg>
  );
}

export function AssistantMascot() {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const nextId = useRef(1);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const list = listRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [messages, loading, open]);

  async function ask(question: string) {
    const text = question.trim();
    if (!text || loading) return;

    setInput("");
    setMessages((current) => [...current, { id: nextId.current++, role: "user", text }]);
    setLoading(true);

    try {
      const response = await fetch("/api/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: text }),
      });
      const payload = (await response.json().catch(() => ({}))) as {
        error?: string;
        answer?: { text: string; provider: string } | null;
        hits?: Hit[];
        llmConfigured?: boolean;
      };

      if (!response.ok) {
        setMessages((current) => [
          ...current,
          {
            id: nextId.current++,
            role: "assistant",
            text: payload.error ?? "Asisten sedang tidak dapat dihubungi.",
          },
        ]);
        return;
      }

      const hits = Array.isArray(payload.hits) ? payload.hits : [];
      const answer = payload.answer ?? null;
      const summary = answer
        ? answer.text
        : hits.length > 0
          ? `Ditemukan ${hits.length} dokumen relevan. Buka dokumen sumber di bawah untuk memeriksa isinya.`
          : "Tidak ada dokumen yang cocok. Coba kata lain yang lebih umum.";

      setMessages((current) => [
        ...current,
        {
          id: nextId.current++,
          role: "assistant",
          text: summary,
          hits,
          llmConfigured: Boolean(payload.llmConfigured),
          provider: answer?.provider ?? null,
        },
      ]);
    } catch {
      setMessages((current) => [
        ...current,
        {
          id: nextId.current++,
          role: "assistant",
          text: "Tidak dapat menghubungi server. Periksa koneksi lalu coba lagi.",
        },
      ]);
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      {open ? (
        <div
          role="dialog"
          aria-label="Asisten Arsip"
          className="animate-fade-up fixed bottom-[calc(8.5rem+env(safe-area-inset-bottom))] right-4 z-40 flex h-[min(66dvh,520px)] w-[calc(100vw-32px)] max-w-[400px] flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-[0_30px_80px_-30px_rgba(10,31,68,0.55)] lg:bottom-24 lg:right-6 lg:h-[min(70vh,560px)]"
        >
          <div className="relative flex items-center gap-2.5 overflow-hidden bg-navy-900 px-3.5 py-3 text-white">
            <div className="pointer-events-none absolute -right-8 -top-10 size-24 rounded-full bg-teal/20 blur-2xl" />
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-white">
              <ArchiveMascot className="size-7" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[13px] font-semibold leading-tight">Asisten Arsip</p>
              <p className="text-[10px] text-navy-300">Cari dokumen &amp; baca kutipannya</p>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="grid size-8 shrink-0 place-items-center rounded-lg text-navy-200 transition-colors hover:bg-white/10 hover:text-white"
              aria-label="Tutup asisten"
            >
              <X className="size-4" />
            </button>
          </div>

          <div ref={listRef} className="flex-1 space-y-3 overflow-y-auto p-3">
            {messages.length === 0 ? (
              <div className="rounded-xl bg-canvas p-3">
                <p className="flex items-center gap-1.5 text-[12px] font-medium text-navy-900">
                  <Sparkles className="size-3.5 text-accent-blue" /> Tanya apa saja soal arsip
                </p>
                <p className="mt-1 text-[11px] leading-relaxed text-muted">
                  Asisten mencari di dokumen yang boleh Anda akses dan menampilkan kutipan +
                  tautan sumbernya.
                </p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {SUGGESTIONS.map((suggestion) => (
                    <button
                      key={suggestion}
                      type="button"
                      onClick={() => void ask(suggestion)}
                      className="rounded-full border border-line bg-surface px-2.5 py-1 text-[10.5px] text-navy-800 transition-colors hover:border-navy-200 hover:bg-navy-50"
                    >
                      {suggestion}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}

            {messages.map((message) =>
              message.role === "user" ? (
                <div key={message.id} className="flex justify-end">
                  <p className="max-w-[85%] rounded-xl rounded-br-sm bg-navy-900 px-3 py-2 text-[12px] leading-relaxed text-white">
                    {message.text}
                  </p>
                </div>
              ) : (
                <div key={message.id} className="max-w-[92%] rounded-xl rounded-bl-sm bg-canvas p-2.5">
                  <p className="whitespace-pre-wrap text-[12px] leading-relaxed text-navy-800">
                    {message.text}
                  </p>

                  {message.hits && message.hits.length > 0 ? (
                    <ul className="mt-2 space-y-1.5">
                      {message.hits.slice(0, 5).map((hit) => (
                        <li key={hit.id}>
                          <Link
                            href={hit.href}
                            onClick={() => setOpen(false)}
                            className="block rounded-lg border border-line bg-surface px-2 py-1.5 transition-colors hover:border-navy-200 hover:bg-navy-50"
                          >
                            <span className="flex items-center justify-between gap-1.5 text-[10.5px] font-semibold text-navy-900">
                              {hit.docNumber}
                              <ArrowRight className="size-3 shrink-0 text-accent-blue" />
                            </span>
                            <span className="block truncate text-[10.5px] text-muted">
                              {hit.title}
                            </span>
                            {hit.snippet ? (
                              <span className="mt-0.5 line-clamp-2 block text-[10px] leading-snug text-slate-400">
                                {hit.snippet}
                              </span>
                            ) : hit.snippetLocked ? (
                              <span className="mt-0.5 block text-[10px] text-slate-400">
                                Kutipan dikunci untuk role Anda.
                              </span>
                            ) : null}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  ) : null}

                  {message.provider ? (
                    <p className="mt-1.5 text-[9.5px] text-slate-400">
                      Jawaban AI ({message.provider}) - periksa sumbernya.
                    </p>
                  ) : message.llmConfigured === false ? (
                    <p className="mt-1.5 text-[9.5px] text-slate-400">
                      Mode pencarian - LLM belum dikonfigurasi.
                    </p>
                  ) : null}
                </div>
              ),
            )}

            {loading ? (
              <div className="flex w-fit items-center gap-1 rounded-xl bg-canvas px-3 py-2.5">
                {[0, 1, 2].map((index) => (
                  <span
                    key={index}
                    className="typing-dot size-1.5 rounded-full bg-navy-400"
                    style={{ animationDelay: `${index * 0.15}s` }}
                  />
                ))}
              </div>
            ) : null}
          </div>

          <form
            onSubmit={(event) => {
              event.preventDefault();
              void ask(input);
            }}
            className="flex items-center gap-2 border-t border-line p-2.5"
          >
            <input
              value={input}
              onChange={(event) => setInput(event.target.value)}
              placeholder="Tanya soal arsip…"
              maxLength={300}
              aria-label="Pertanyaan untuk asisten arsip"
              className="h-9 min-w-0 flex-1 rounded-lg border border-line bg-canvas px-3 text-[12px] text-ink outline-none transition-colors placeholder:text-slate-400 focus:border-accent-blue focus:bg-surface focus:ring-2 focus:ring-accent-blue/15"
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              className="grid size-9 shrink-0 place-items-center rounded-lg bg-navy-900 text-white transition-colors hover:bg-navy-800 disabled:opacity-40"
              aria-label="Kirim pertanyaan"
            >
              <Send className="size-4" />
            </button>
          </form>
        </div>
      ) : null}

      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-label={open ? "Tutup asisten arsip" : "Buka asisten arsip"}
        aria-expanded={open}
        className={cn(
          "group fixed bottom-[calc(5rem+env(safe-area-inset-bottom))] right-4 z-40 grid size-14 place-items-center rounded-full border border-line bg-surface shadow-[0_18px_40px_-18px_rgba(10,31,68,0.6)] transition-all duration-300 hover:-translate-y-0.5 hover:shadow-[0_22px_44px_-18px_rgba(10,31,68,0.7)] lg:bottom-6 lg:right-6",
          open && "bg-navy-50",
        )}
      >
        <ArchiveMascot className="size-10" />
        <span className="absolute -right-0.5 -top-0.5 size-3 rounded-full border-2 border-surface bg-teal" />
      </button>
    </>
  );
}
