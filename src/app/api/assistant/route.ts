import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { askAssistant } from "@/lib/services/assistant";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Tanya asisten arsip dari widget chat. */
export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Sesi tidak valid." }, { status: 401 });
  }

  const body = (await request.json().catch(() => null)) as { question?: unknown } | null;
  const question = typeof body?.question === "string" ? body.question.trim().slice(0, 300) : "";

  if (!question) {
    return NextResponse.json({ error: "Pertanyaan tidak boleh kosong." }, { status: 400 });
  }

  const result = await askAssistant(user, question);

  return NextResponse.json({
    question: result.question,
    answer: result.answer,
    hits: result.hits,
    llmConfigured: result.llmConfigured,
  });
}
