import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSessionUserId } from "@/lib/session-user";
import { canAccessQuiz } from "@/lib/quiz-access";
import { examResultSchema, recordExamResult } from "@/lib/exam-results";

// Records a finished exam of the signed-in user (best grade shown next to each exam).
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const userId = await getSessionUserId();
  if (!userId) return NextResponse.json({ error: "Non authentifié." }, { status: 401 });

  const quiz = await prisma.quiz.findUnique({ where: { id }, select: { status: true, creatorId: true } });
  if (!quiz || !canAccessQuiz(quiz, userId)) return NextResponse.json({ error: "Quiz introuvable." }, { status: 404 });

  const parsed = examResultSchema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });

  await recordExamResult(id, { userId }, parsed.data);
  return NextResponse.json({ ok: true });
}
