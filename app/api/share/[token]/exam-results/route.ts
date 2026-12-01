import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { readGuestAccess } from "@/lib/guest-access";
import { examResultSchema, recordExamResult } from "@/lib/exam-results";

// Guest counterpart of /api/quizzes/[id]/exam-results.
export async function POST(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;

  const link = await prisma.guestAccess.findUnique({ where: { token }, select: { quizId: true } });
  if (!link) return NextResponse.json({ error: "Lien invalide." }, { status: 404 });

  const guestAccessId = await readGuestAccess(token);
  if (!guestAccessId) return NextResponse.json({ error: "Accès expiré." }, { status: 401 });

  const parsed = examResultSchema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });

  await recordExamResult(link.quizId, { guestAccessId }, parsed.data);
  return NextResponse.json({ ok: true });
}
