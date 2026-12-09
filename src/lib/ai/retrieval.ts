import { tokenize } from "./text";

/**
 * Retrieval berbasis teks (TF-IDF + cosine) - berjalan penuh offline tanpa
 * model. Ini lapisan pencarian relevan yang memberi konteks ke LLM (RAG).
 * Bila nanti dipasang embedding model, cukup ganti fungsi rankDocuments.
 */

export type RankableDocument = {
  id: string;
  title: string;
  docNumber: string;
  text: string;
};

export type RankedDocument = {
  id: string;
  score: number;
  matchedTerms: string[];
};

export function rankDocuments(
  documents: RankableDocument[],
  query: string,
  limit = 8,
): RankedDocument[] {
  const queryTerms = [...new Set(tokenize(query))];
  if (queryTerms.length === 0 || documents.length === 0) return [];

  const prepared = documents.map((document) => {
    const titleTokens = tokenize(document.title);
    const numberTokens = tokenize(document.docNumber);
    const bodyTokens = tokenize(document.text);
    const counts = new Map<string, number>();
    const add = (tokens: string[], weight: number) => {
      for (const token of tokens) {
        counts.set(token, (counts.get(token) ?? 0) + weight);
      }
    };
    add(bodyTokens, 1);
    add(titleTokens, 3);
    add(numberTokens, 2.5);

    return {
      document,
      counts,
      length: Math.max(1, bodyTokens.length + titleTokens.length * 3 + numberTokens.length),
      titleLower: document.title.toLowerCase(),
      numberLower: document.docNumber.toLowerCase(),
    };
  });

  const total = prepared.length;

  const scored = prepared.map((item) => {
    let score = 0;
    const matchedTerms: string[] = [];

    for (const term of queryTerms) {
      const tf = item.counts.get(term) ?? 0;
      if (tf === 0) continue;

      matchedTerms.push(term);
      const df = prepared.reduce(
        (count, other) => count + ((other.counts.get(term) ?? 0) > 0 ? 1 : 0),
        0,
      );
      const idf = Math.log((total + 1) / (df + 1)) + 1;
      score += (tf * idf) / Math.sqrt(item.length);

      if (item.titleLower.includes(term)) score += 0.35 * idf;
      if (item.numberLower.includes(term)) score += 0.5 * idf;
    }

    // Bonus bila seluruh frasa muncul persis.
    const phrase = query.trim().toLowerCase();
    if (phrase.length > 3 && item.titleLower.includes(phrase)) score *= 1.5;

    return { id: item.document.id, score, matchedTerms };
  });

  return scored
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((item) => ({
      id: item.id,
      score: Math.round(item.score * 1000) / 1000,
      matchedTerms: item.matchedTerms,
    }));
}
