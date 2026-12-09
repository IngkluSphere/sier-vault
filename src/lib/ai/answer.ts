/**
 * Pembuatan jawaban asisten (RAG) dengan penyedia yang dapat dikonfigurasi.
 *
 * Tanpa konfigurasi, aplikasi tetap berfungsi sebagai pencarian relevan:
 * `generateAnswer` mengembalikan null dan UI menampilkan kutipan dokumen.
 *
 * Aktifkan salah satu lewat .env:
 * - OLLAMA_URL=http://127.0.0.1:11434  (model lokal, mis. OLLAMA_MODEL=qwen2.5:7b)
 * - AI_CHAT_URL=https://api.contoh.com/v1/chat/completions + AI_CHAT_KEY=... + AI_CHAT_MODEL=...
 */

export type AssistantContext = {
  index: number;
  docNumber: string;
  title: string;
  excerpt: string;
};

export type GeneratedAnswer = { text: string; provider: string };

const SYSTEM_PROMPT = `Anda asisten arsip perusahaan SIER-Vault.
Jawab HANYA berdasarkan konteks dokumen yang diberikan.
Aturan:
- Kutip sumber dengan tanda [1], [2] sesuai nomor konteks.
- Jika jawaban tidak ada di konteks, katakan dengan jujur bahwa informasi itu tidak ditemukan dan sarankan pencarian lain.
- Jangan mengarang nomor dokumen, tanggal, nilai, atau pihak.
- Jawab singkat dalam Bahasa Indonesia (maksimal 6 kalimat).
- Anda bukan penasihat hukum; jangan memberi kesimpulan hukum.`;

function buildUserPrompt(question: string, contexts: AssistantContext[]): string {
  const contextText = contexts
    .map(
      (context) =>
        `[${context.index}] ${context.docNumber} - ${context.title}\n${context.excerpt}`,
    )
    .join("\n\n");

  return `Pertanyaan pengguna: ${question}\n\nKonteks dokumen:\n${contextText}\n\nJawab dengan kutipan [n] bila relevan.`;
}

export async function generateAnswer(
  question: string,
  contexts: AssistantContext[],
): Promise<GeneratedAnswer | null> {
  if (contexts.length === 0) return null;

  const userPrompt = buildUserPrompt(question, contexts);

  const ollamaUrl = process.env.OLLAMA_URL;
  if (ollamaUrl) {
    const model = process.env.OLLAMA_MODEL ?? "qwen2.5:7b";
    try {
      const response = await fetch(`${ollamaUrl.replace(/\/$/, "")}/api/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model,
          stream: false,
          options: { temperature: 0.1 },
          messages: [
            { role: "system", content: SYSTEM_PROMPT },
            { role: "user", content: userPrompt },
          ],
        }),
        signal: AbortSignal.timeout(30_000),
      });
      if (response.ok) {
        const data = (await response.json()) as { message?: { content?: string } };
        const text = data.message?.content?.trim();
        if (text) return { text, provider: `Ollama · ${model}` };
      }
    } catch {
      // Jatuh ke mode pencarian bila model lokal tidak tersedia.
    }
  }

  const chatUrl = process.env.AI_CHAT_URL;
  const chatKey = process.env.AI_CHAT_KEY;
  if (chatUrl && chatKey) {
    const model = process.env.AI_CHAT_MODEL ?? "gpt-4o-mini";
    try {
      const response = await fetch(chatUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${chatKey}`,
        },
        body: JSON.stringify({
          model,
          temperature: 0.1,
          max_tokens: 400,
          messages: [
            { role: "system", content: SYSTEM_PROMPT },
            { role: "user", content: userPrompt },
          ],
        }),
        signal: AbortSignal.timeout(30_000),
      });
      if (response.ok) {
        const data = (await response.json()) as {
          choices?: { message?: { content?: string } }[];
        };
        const text = data.choices?.[0]?.message?.content?.trim();
        if (text) return { text, provider: `API · ${model}` };
      }
    } catch {
      // Jatuh ke mode pencarian.
    }
  }

  return null;
}

/** Apakah ada penyedia LLM yang dikonfigurasi (untuk teks UI). */
export function hasLlmProvider(): boolean {
  return Boolean(
    process.env.OLLAMA_URL || (process.env.AI_CHAT_URL && process.env.AI_CHAT_KEY),
  );
}
