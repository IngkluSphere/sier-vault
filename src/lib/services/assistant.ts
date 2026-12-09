import "server-only";
import type { CurrentUser } from "@/lib/auth/session";
import { canAccessFile } from "@/lib/auth/roles";
import type { ConfidentialityLevel } from "@/lib/auth/roles";
import { prisma } from "@/lib/db";
import { documentScopeFor } from "./document-access";
import { generateAnswer, hasLlmProvider } from "@/lib/ai/answer";
import { rankDocuments } from "@/lib/ai/retrieval";
import { buildSnippet } from "@/lib/ai/text";

export type AssistantHit = {
  id: string;
  docNumber: string;
  title: string;
  category: string;
  division: string;
  confidentiality: string;
  snippet: string;
  snippetLocked: boolean;
  matchedTerms: string[];
  score: number;
  href: string;
};

export type AssistantResult = {
  question: string;
  hits: AssistantHit[];
  answer: { text: string; provider: string } | null;
  llmConfigured: boolean;
};

const MAX_DOCUMENTS = 500;

export async function askAssistant(
  user: CurrentUser,
  rawQuestion: string,
): Promise<AssistantResult> {
  const question = rawQuestion.trim().slice(0, 300);
  const llmConfigured = hasLlmProvider();

  if (!question) {
    return { question, hits: [], answer: null, llmConfigured };
  }

  // Kewenangan dokumen tetap dari scope role; asisten tidak pernah
  // memperluas akses.
  const documents = await prisma.document.findMany({
    where: documentScopeFor(user),
    orderBy: { createdAt: "desc" },
    take: MAX_DOCUMENTS,
    include: {
      category: { select: { name: true } },
      division: { select: { name: true } },
      versions: {
        where: { isCurrent: true },
        take: 1,
        select: { ocrText: true },
      },
    },
  });

  const rankable = documents.map((document) => ({
    id: document.id,
    title: document.title,
    docNumber: document.docNumber,
    text: [document.title, document.docNumber, document.versions[0]?.ocrText ?? ""].join("\n"),
  }));

  const ranked = rankDocuments(rankable, question, 8);
  const byId = new Map(documents.map((document) => [document.id, document]));

  const hits: AssistantHit[] = ranked.map((result) => {
    const document = byId.get(result.id)!;
    const canOpen = canAccessFile(
      user.role,
      document.confidentiality as ConfidentialityLevel,
      user.divisionId,
      document.divisionId,
    );
    const ocrText = document.versions[0]?.ocrText ?? "";
    const snippet = canOpen
      ? buildSnippet(ocrText || document.title, result.matchedTerms)
      : "";

    return {
      id: document.id,
      docNumber: document.docNumber,
      title: document.title,
      category: document.category.name,
      division: document.division.name,
      confidentiality: document.confidentiality,
      snippet,
      snippetLocked: !canOpen && Boolean(ocrText),
      matchedTerms: result.matchedTerms,
      score: result.score,
      href: `/documents/${document.id}`,
    };
  });

  const answer = await generateAnswer(
    question,
    hits
      .filter((hit) => hit.snippet)
      .map((hit, index) => ({
        index: index + 1,
        docNumber: hit.docNumber,
        title: hit.title,
        excerpt: hit.snippet,
      })),
  );

  return { question, hits, answer, llmConfigured };
}
