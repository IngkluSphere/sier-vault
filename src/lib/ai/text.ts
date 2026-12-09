/** Pembersihan teks & tokenisasi ringan untuk Bahasa Indonesia. */

const STOPWORDS = new Set([
  "yang",
  "dan",
  "di",
  "ke",
  "dari",
  "untuk",
  "dengan",
  "pada",
  "adalah",
  "itu",
  "ini",
  "atau",
  "juga",
  "akan",
  "telah",
  "sudah",
  "belum",
  "oleh",
  "dalam",
  "sebagai",
  "para",
  "atas",
  "saat",
  "agar",
  "bisa",
  "dapat",
  "tidak",
  "ada",
  "nya",
  "serta",
  "antara",
  "kepada",
  "bagi",
  "kami",
  "kita",
  "anda",
  "saya",
  "mereka",
  "dia",
  "the",
  "and",
  "of",
]);

export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .map((token) => token.trim())
    .filter((token) => token.length >= 2 && !STOPWORDS.has(token));
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Potongan teks di sekitar kata yang cocok, untuk ditampilkan sebagai kutipan. */
export function buildSnippet(text: string, terms: string[], length = 180): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return "";

  if (terms.length === 0) return clean.slice(0, length) + (clean.length > length ? "…" : "");

  const pattern = new RegExp(terms.map(escapeRegExp).join("|"), "i");
  const match = pattern.exec(clean);
  if (!match) return clean.slice(0, length) + (clean.length > length ? "…" : "");

  const start = Math.max(0, match.index - Math.floor(length / 3));
  const end = Math.min(clean.length, start + length);
  const prefix = start > 0 ? "…" : "";
  const suffix = end < clean.length ? "…" : "";
  return `${prefix}${clean.slice(start, end).trim()}${suffix}`;
}

/** Pecah teks menjadi bagian bertanda (untuk <mark>) berdasarkan istilah pencarian. */
export function highlightParts(
  text: string,
  terms: string[],
): { text: string; match: boolean }[] {
  if (terms.length === 0) return [{ text, match: false }];

  const pattern = new RegExp(`(${terms.map(escapeRegExp).join("|")})`, "gi");
  return text
    .split(pattern)
    .filter((part) => part.length > 0)
    .map((part) => ({
      text: part,
      match: terms.some((term) => part.toLowerCase() === term.toLowerCase()),
    }));
}
