import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { readGuestAccess } from "@/lib/guest-access";
import { buildCarouselChapters, flattenChapters } from "@/lib/carousel-data";
import { getGlobalPoints } from "@/lib/points";
import { getGuestLeaderboard } from "@/lib/guest-leaderboard";
import { buildThemeStyle, buildLevel2Style } from "@/lib/quiz-theme-style";
import ExamLauncher from "@/components/ExamLauncher";
import SimulationLauncher from "@/components/SimulationLauncher";
import FichesExamLauncher from "@/components/FichesExamLauncher";
import { fichesMarkerPrefix } from "@/lib/fiches-exam";
import BlankExamLauncher from "@/components/BlankExamLauncher";
import { blankMarker } from "@/lib/blank-exam";
import { getBestGrades } from "@/lib/exam-results";
import QuizCarousel from "@/components/QuizCarousel";
import PointsSummary from "@/components/PointsSummary";
import GuestLeaderboard from "@/components/GuestLeaderboard";
import DuelInbox from "@/components/DuelInbox";

export default async function SharedQuizPlayPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ chapter?: string; points?: string; grid?: string }>;
}) {
  const { token } = await params;
  const { chapter, points, grid } = await searchParams;

  const link = await prisma.guestAccess.findUnique({
    where: { token },
    include: {
      quiz: {
        include: {
          themes: { where: { enabled: true }, orderBy: { order: "asc" }, include: { theme: { include: { questions: true } } } },
          guestLinks: { select: { id: true, guestName: true } },
        },
      },
    },
  });
  if (!link) notFound();
  const quiz = link.quiz;

  const guestAccessId = await readGuestAccess(token);
  if (!guestAccessId) {
    return (
      <div className="mx-auto w-full max-w-2xl px-6 py-16 text-center">
        <h1 className="qz-start-title" style={{ fontSize: "1.5rem" }}>
          Acces expire
        </h1>
        <p className="qz-start-subtitle mt-2">
          Ce lien a ete rouvert sur un autre appareil, ou vous n&apos;avez pas encore ouvert le lien de partage.
        </p>
        <Link href={`/share/${token}`} className="qz-btn-primary mt-6" style={{ display: "inline-block", width: "auto" }}>
          Reutiliser ce lien
        </Link>
      </div>
    );
  }

  const chapters = await buildCarouselChapters(
    quiz.themes.map((t) => ({ ...t.theme, parentThemeId: t.parentThemeId })),
    { guestAccessId }
  );
  const { earned, max } = getGlobalPoints(flattenChapters(chapters), { reponseLibreBadgeEnabled: quiz.reponseLibreBadgeEnabled });

  const leaderboard = await getGuestLeaderboard(
    quiz.guestLinks,
    quiz.themes.flatMap((t) => t.theme.questions.map((q) => q.id)),
    quiz.themes.map((t) => t.theme.id),
    quiz.reponseLibreBadgeEnabled
  );

  // The "Examen fiches" questions live in themes linked to no quiz (lib/fiches-exam.ts).
  // Best grade per exam, shown next to each exam to give a target to beat.
  const bestGrades = await getBestGrades(quiz.id, { guestAccessId });
  const hasHardFichesExam =
    (await prisma.theme.count({ where: { description: { startsWith: fichesMarkerPrefix(quiz.id, "FICHES_DIFFICILE") } } })) > 0;
  const blankCount = await prisma.question.count({ where: { theme: { description: blankMarker(quiz.id) } } });
  const hasFichesExam = (await prisma.theme.count({ where: { description: { startsWith: fichesMarkerPrefix(quiz.id) } } })) > 0;

  return (
    <div className="mx-auto w-full max-w-4xl px-6 py-10" style={{ position: "relative", ...buildThemeStyle(quiz.themeColors) }}>
      <PointsSummary
        earned={earned}
        max={max}
        entryPoints={points ? Number(points) : undefined}
        reponseLibreBadgeEnabled={quiz.reponseLibreBadgeEnabled}
      />

      <DuelInbox token={token} />

      <div className="qz-start-header">
        <h1 className="qz-start-title">{quiz.title}</h1>
        {quiz.description && <p className="qz-start-subtitle">{quiz.description}</p>}
        <p className="qz-start-subtitle" style={{ fontSize: "0.75rem", marginTop: "0.25rem" }}>
          Vous testez ce quiz en tant qu&apos;invite, via un lien partage.
        </p>
      </div>

      <div className="mt-8">
        {chapters.length === 0 ? (
          <p className="text-center text-zinc-600">Ce quiz n&apos;a pas encore de chapitre.</p>
        ) : (
          <QuizCarousel
            basePath={`/share/${token}`}
            chapters={chapters}
            reponseLibreBadgeEnabled={quiz.reponseLibreBadgeEnabled}
            initialChapterId={chapter}
            pointsBefore={earned}
            entryGrid={grid}
            level2Style={buildLevel2Style(quiz.themeColors)}
          />
        )}
      </div>

      {chapters.length > 0 && <ExamLauncher href={`/share/${token}/session?mode=EXAM`} best={bestGrades["TEST"]} />}
      {chapters.length > 0 && <SimulationLauncher href={`/share/${token}/session?mode=SIMULATION`} best={bestGrades} />}
      {hasFichesExam && <FichesExamLauncher href={`/share/${token}/session?mode=FICHES`} best={bestGrades} />}
      {hasHardFichesExam && (
        <FichesExamLauncher href={`/share/${token}/session?mode=FICHES_DIFFICILE`} best={bestGrades} variant="FICHES_DIFFICILE" />
      )}
      {blankCount > 0 && <BlankExamLauncher href={`/share/${token}/session?mode=BLANC`} count={blankCount} best={bestGrades["BLANC"]} />}

      {leaderboard.length > 0 && (
        <div className="mt-6">
          <GuestLeaderboard entries={leaderboard} challenge={{ token, currentGuestId: guestAccessId }} />
        </div>
      )}
    </div>
  );
}
