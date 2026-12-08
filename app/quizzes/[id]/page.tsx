import { notFound } from "next/navigation";
import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { getSessionUserId } from "@/lib/session-user";
import { canAccessQuiz } from "@/lib/quiz-access";
import { buildCarouselChapters, flattenChapters } from "@/lib/carousel-data";
import { getGlobalPoints } from "@/lib/points";
import { getGuestLeaderboard } from "@/lib/guest-leaderboard";
import { buildThemeStyle, buildLevel2Style } from "@/lib/quiz-theme-style";
import QuizCarousel from "@/components/QuizCarousel";
import PointsSummary from "@/components/PointsSummary";
import GuestLeaderboard from "@/components/GuestLeaderboard";
import ShareSection from "@/components/ShareSection";
import ExamLauncher from "@/components/ExamLauncher";
import SimulationLauncher from "@/components/SimulationLauncher";
import FichesExamLauncher from "@/components/FichesExamLauncher";
import { fichesMarkerPrefix } from "@/lib/fiches-exam";
import BlankExamLauncher from "@/components/BlankExamLauncher";
import { blankMarker } from "@/lib/blank-exam";
import { getBestGrades } from "@/lib/exam-results";

export default async function QuizDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ chapter?: string; points?: string; grid?: string }>;
}) {
  const { id } = await params;
  const { chapter, points, grid } = await searchParams;
  const userId = await getSessionUserId();

  const quiz = await prisma.quiz.findUnique({
    where: { id },
    include: {
      themes: {
        where: { enabled: true },
        orderBy: { order: "asc" },
        include: { theme: { include: { questions: true } } },
      },
      guestLinks: {
        select: { id: true, token: true, guestName: true },
        orderBy: { createdAt: "asc" },
      },
    },
  });
  if (!quiz || !canAccessQuiz(quiz, userId)) notFound();

  const isOwner = userId === quiz.creatorId;
  const chapters = await buildCarouselChapters(
    quiz.themes.map((t) => ({ ...t.theme, parentThemeId: t.parentThemeId })),
    userId ? { userId } : null
  );
  const { earned, max } = getGlobalPoints(flattenChapters(chapters), { reponseLibreBadgeEnabled: quiz.reponseLibreBadgeEnabled });

  const leaderboard = isOwner
    ? await getGuestLeaderboard(
        quiz.guestLinks,
        quiz.themes.flatMap((t) => t.theme.questions.map((q) => q.id)),
        quiz.themes.map((t) => t.theme.id),
        quiz.reponseLibreBadgeEnabled
      )
    : [];

  // The "Examen fiches" questions live in themes linked to no quiz (lib/fiches-exam.ts).
  // Best grade per exam, shown next to each exam to give a target to beat.
  const bestGrades = await getBestGrades(quiz.id, userId ? { userId } : null);
  const hasHardFichesExam =
    (await prisma.theme.count({ where: { description: { startsWith: fichesMarkerPrefix(quiz.id, "FICHES_DIFFICILE") } } })) > 0;
  const blankCount = await prisma.question.count({ where: { theme: { description: blankMarker(quiz.id) } } });
  const hasFichesExam = (await prisma.theme.count({ where: { description: { startsWith: fichesMarkerPrefix(quiz.id) } } })) > 0;

  return (
    <div className="mx-auto w-full max-w-4xl px-6 py-10" style={{ position: "relative", ...buildThemeStyle(quiz.themeColors) }}>
      {userId && (
        <PointsSummary
          earned={earned}
          max={max}
          entryPoints={points ? Number(points) : undefined}
          reponseLibreBadgeEnabled={quiz.reponseLibreBadgeEnabled}
        />
      )}

      <div className="qz-start-header">
        <h1 className="qz-start-title">{quiz.title}</h1>
        {quiz.description && <p className="qz-start-subtitle">{quiz.description}</p>}
      </div>

      <div className="mt-8">
        {chapters.length === 0 ? (
          <p className="text-center text-zinc-600">Ce quiz n&apos;a pas encore de chapitre.</p>
        ) : (
          <QuizCarousel
            basePath={`/quizzes/${quiz.id}`}
            chapters={chapters}
            reponseLibreBadgeEnabled={quiz.reponseLibreBadgeEnabled}
            initialChapterId={chapter}
            pointsBefore={earned}
            entryGrid={grid}
            level2Style={buildLevel2Style(quiz.themeColors)}
          />
        )}
      </div>

      {chapters.length > 0 && <ExamLauncher href={`/quizzes/${quiz.id}/session?mode=EXAM`} best={bestGrades["TEST"]} />}
      {chapters.length > 0 && <SimulationLauncher href={`/quizzes/${quiz.id}/session?mode=SIMULATION`} best={bestGrades} />}
      {hasFichesExam && <FichesExamLauncher href={`/quizzes/${quiz.id}/session?mode=FICHES`} best={bestGrades} />}
      {hasHardFichesExam && (
        <FichesExamLauncher href={`/quizzes/${quiz.id}/session?mode=FICHES_DIFFICILE`} best={bestGrades} variant="FICHES_DIFFICILE" />
      )}
      {blankCount > 0 && <BlankExamLauncher href={`/quizzes/${quiz.id}/session?mode=BLANC`} count={blankCount} best={bestGrades["BLANC"]} />}

      {isOwner && leaderboard.length > 0 && (
        <div className="mt-6">
          <GuestLeaderboard entries={leaderboard} />
        </div>
      )}

      {isOwner && (
        <div className="mt-6 flex justify-center gap-3">
          <Link href={`/quizzes/${quiz.id}/edit`} className="qz-btn-secondary" style={{ display: "inline-block", width: "auto" }}>
            Editer le quiz
          </Link>
          <Link href={`/quizzes/${quiz.id}/comments`} className="qz-btn-secondary" style={{ display: "inline-block", width: "auto" }}>
            Commentaires des invites
          </Link>
        </div>
      )}

      {isOwner && <ShareSection quizId={quiz.id} initialLinks={quiz.guestLinks} />}
    </div>
  );
}
