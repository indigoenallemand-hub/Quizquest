import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getPublicView } from "@/lib/question-resolver";
import { readGuestAccess } from "@/lib/guest-access";
import { getQuestionStatuses } from "@/lib/question-progress";
import { chapterTitles, drawExamQuestions } from "@/lib/exam";
import { drawSimulation, isSimulationBranch } from "@/lib/simulation";
import { BLANK_DURATION_MS, blankMarker } from "@/lib/blank-exam";
import { drawFichesExam, fichesMarkerPrefix, fichesVariantFromParam, isFichesBranch } from "@/lib/fiches-exam";

export async function GET(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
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

  const link = await prisma.guestAccess.findUnique({
    where: { token },
    select: {
      quiz: {
        select: {
          id: true,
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
      },
    },
  });
  if (!link) return NextResponse.json({ error: "Lien invalide." }, { status: 404 });

  const guestAccessId = await readGuestAccess(token);
  if (!guestAccessId) return NextResponse.json({ error: "Accès expiré." }, { status: 401 });

  if (blanc) {
    const theme = await prisma.theme.findFirst({
      where: { description: blankMarker(link.quiz.id) },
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
      where: { description: { startsWith: fichesMarkerPrefix(link.quiz.id, fichesVariant) } },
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
    const titles = chapterTitles(link.quiz.themes);
    const { branches, questions } = drawSimulation(
      link.quiz.themes.map(({ parentThemeId, theme }) => ({
        themeId: theme.id,
        title: theme.title,
        parentThemeId,
        questions: theme.questions.map((q) => ({ ...q, themeTitle: titles.get(theme.id) })),
      })),
      onlyBranch
    );
    return NextResponse.json({
      branches,
      themes: branches.map((b) => ({
        id: b.key,
        title: b.label,
        questions: (questions.get(b.key) ?? []).map((q) => ({ ...getPublicView(q), themeTitle: q.themeTitle })),
      })),
    });
  }

  if (exam) {
    const titles = chapterTitles(link.quiz.themes);
    const drawn = drawExamQuestions(
      link.quiz.themes.map(({ parentThemeId, theme }) => ({
        themeId: theme.id,
        title: theme.title,
        parentThemeId,
        questions: theme.questions.map((q) => ({ ...q, themeTitle: titles.get(theme.id) })),
      }))
    );
    return NextResponse.json({
      themes: [
        { id: "exam", title: "LE TEST", questions: drawn.map((q) => ({ ...getPublicView(q), themeTitle: q.themeTitle })) },
      ],
    });
  }

  const selectedThemes = themeId ? link.quiz.themes.filter((t) => t.theme.id === themeId) : link.quiz.themes;

  const statuses = withStatus
    ? await getQuestionStatuses({ guestAccessId }, selectedThemes.flatMap(({ theme }) => theme.questions.map((q) => q.id)))
    : undefined;

  const themes = selectedThemes.map(({ theme }) => ({
    id: theme.id,
    title: theme.title,
    questions: theme.questions.map((q) => ({ ...getPublicView(q), status: statuses?.get(q.id) })),
  }));

  return NextResponse.json({ themes });
}
