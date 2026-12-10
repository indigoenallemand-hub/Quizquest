import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getPublicView } from "@/lib/question-resolver";
import { getSessionUserId } from "@/lib/session-user";
import { canAccessQuiz } from "@/lib/quiz-access";
import { getQuestionStatuses } from "@/lib/question-progress";
import { chapterTitles, drawExamQuestions } from "@/lib/exam";
import { drawSimulation, isSimulationBranch } from "@/lib/simulation";
import { BLANK_DURATION_MS, blankMarker } from "@/lib/blank-exam";
import { drawFichesExam, fichesMarkerPrefix, fichesVariantFromParam, isFichesBranch } from "@/lib/fiches-exam";

// Returns the resolved, answer-safe question set for a full quiz session:
// CALCUL questions get fresh server-generated variables on every call.
// With ?status=1, each question also carries the caller's progress status
// (used by the "only missed questions" training option).
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const userId = await getSessionUserId();
  const searchParams = new URL(request.url).searchParams;
  const themeId = searchParams.get("themeId");
  const withStatus = searchParams.get("status") === "1";
  // ?exam=1: "LE TEST", a weighted random draw across every enabled chapter.
  const exam = searchParams.get("exam") === "1";
  // ?simulation=1: "Simulateur d'examen", 8 exams (one per branch) drawn in order.
  const simulation = searchParams.get("simulation") === "1";
  // &branch=<key>: only that branch of the simulator ("test individuel").
  const branchParam = searchParams.get("branch");
  const onlyBranch = branchParam && isSimulationBranch(branchParam) ? branchParam : undefined;
  // ?fiches=1: "Examen fiches ImmoBase", the simulator formula on the questions
  // written from the presentation sheets (see lib/fiches-exam.ts).
  // ?fiches=difficile or ?fiches=3: its other sets (FICHES_VARIANTS).
  const fichesVariant = fichesVariantFromParam(searchParams.get("fiches")) ?? "FICHES";
  const fiches = searchParams.has("fiches") && !!fichesVariantFromParam(searchParams.get("fiches"));
  // ?blanc=1: "Test à blanc", the 3 questions of lib/blank-exam.ts.
  const blanc = searchParams.get("blanc") === "1";

  const quiz = await prisma.quiz.findUnique({
    where: { id },
    select: {
      status: true,
      creatorId: true,
      themes: {
        where: { enabled: true },
        orderBy: { order: "asc" },
        select: {
          parentThemeId: true,
          theme: {
            select: {
              id: true,
              title: true,
              questions: { select: { id: true, type: true, content: true, section: true } },
            },
          },
        },
      },
    },
  });
  if (!quiz || !canAccessQuiz(quiz, userId)) return NextResponse.json({ error: "Quiz introuvable." }, { status: 404 });

  if (blanc) {
    const theme = await prisma.theme.findFirst({
      where: { description: blankMarker(id) },
      select: { id: true, title: true, questions: { select: { id: true, type: true, content: true, section: true } } },
    });
    return NextResponse.json({
      durationMs: BLANK_DURATION_MS,
      themes: theme
        ? [{ id: theme.id, title: theme.title, questions: theme.questions.map((q) => ({ ...getPublicView(q), themeId: theme.id })) }]
        : [],
    });
  }

  if (fiches) {
    const themes = await prisma.theme.findMany({
      where: { description: { startsWith: fichesMarkerPrefix(id, fichesVariant) } },
      select: {
        id: true,
        title: true,
        description: true,
        questions: { select: { id: true, type: true, content: true, section: true } },
      },
    });
    const { branches, questions, durationMs } = drawFichesExam(
      themes.map((t) => ({
        title: t.title,
        description: t.description,
        questions: t.questions.map((q) => ({ ...q, themeId: t.id, themeTitle: t.title })),
      })),
      branchParam && isFichesBranch(branchParam) ? branchParam : undefined
    );
    return NextResponse.json({
      branches,
      durationMs,
      themes: branches.map((b) => ({
        id: b.key,
        title: b.label,
        questions: (questions.get(b.key) ?? []).map((q) => ({ ...getPublicView(q), themeId: q.themeId, themeTitle: q.themeTitle })),
      })),
    });
  }

  if (simulation) {
    const titles = chapterTitles(quiz.themes);
    const { branches, questions } = drawSimulation(
      quiz.themes.map(({ parentThemeId, theme }) => ({
        themeId: theme.id,
        title: theme.title,
        parentThemeId,
        questions: theme.questions.map((q) => ({ ...q, themeId: theme.id, themeTitle: titles.get(theme.id) })),
      })),
      onlyBranch
    );
    return NextResponse.json({
      branches,
      themes: branches.map((b) => ({
        id: b.key,
        title: b.label,
        questions: (questions.get(b.key) ?? []).map((q) => ({ ...getPublicView(q), themeId: q.themeId, themeTitle: q.themeTitle })),
      })),
    });
  }

  if (exam) {
    const titles = chapterTitles(quiz.themes);
    const drawn = drawExamQuestions(
      quiz.themes.map(({ parentThemeId, theme }) => ({
        themeId: theme.id,
        title: theme.title,
        parentThemeId,
        questions: theme.questions.map((q) => ({ ...q, themeId: theme.id, themeTitle: titles.get(theme.id) })),
      }))
    );
    return NextResponse.json({
      themes: [
        {
          id: "exam",
          title: "LE TEST",
          questions: drawn.map((q) => ({ ...getPublicView(q), themeId: q.themeId, themeTitle: q.themeTitle })),
        },
      ],
    });
  }

  const selectedThemes = themeId ? quiz.themes.filter((t) => t.theme.id === themeId) : quiz.themes;

  const statuses =
    withStatus && userId
      ? await getQuestionStatuses({ userId }, selectedThemes.flatMap(({ theme }) => theme.questions.map((q) => q.id)))
      : undefined;

  const themes = selectedThemes.map(({ theme }) => ({
    id: theme.id,
    title: theme.title,
    questions: theme.questions.map((q) => ({ ...getPublicView(q), themeId: theme.id, status: statuses?.get(q.id) })),
  }));

  return NextResponse.json({ themes });
}
