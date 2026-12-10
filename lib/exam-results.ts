// Finished exams, kept to show the best grade next to each exam.
// Kinds: TEST ("LE TEST"), SIMULATION (the whole simulator),
// SIMULATION:<branch> (a "test individuel"), FICHES (the whole "Examen
// fiches"), FICHES:<branch>, FICHES_DIFFICILE[:<branch>] and FICHES_3[:<branch>] (its other sets) (one of its branches) and BLANC (the "Test à blanc").

import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { isSimulationBranch } from "@/lib/simulation";
import { isFichesVariant } from "@/lib/fiches-exam";

export type ExamIdentity = { userId: string } | { guestAccessId: string };

export function isExamKind(kind: string): boolean {
  if (kind === "TEST" || kind === "BLANC" || kind === "SIMULATION" || isFichesVariant(kind)) return true;
  const [family, branch, ...rest] = kind.split(":");
  return rest.length === 0 && (family === "SIMULATION" || isFichesVariant(family)) && !!branch && isSimulationBranch(branch);
}

export const examResultSchema = z.object({
  kind: z.string().refine(isExamKind, "Type d'examen inconnu."),
  grade: z.number().min(1).max(6),
  correct: z.number().int().min(0),
  total: z.number().int().min(1),
});

export async function recordExamResult(quizId: string, identity: ExamIdentity, result: z.infer<typeof examResultSchema>) {
  return prisma.examResult.create({ data: { quizId, ...identity, ...result, correct: Math.min(result.correct, result.total) } });
}

// Best grade per exam kind for this person on this quiz.
export async function getBestGrades(quizId: string, identity: ExamIdentity | null): Promise<Record<string, number>> {
  if (!identity) return {};
  const rows = await prisma.examResult.groupBy({
    by: ["kind"],
    where: { quizId, ...identity },
    _max: { grade: true },
  });
  return Object.fromEntries(rows.flatMap((r) => (r._max.grade === null ? [] : [[r.kind, r._max.grade]])));
}
