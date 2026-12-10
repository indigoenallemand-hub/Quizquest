"use client";

import { use } from "react";
import QuizSession from "@/components/QuizSession";
import { FICHES_VARIANTS, isFichesVariant } from "@/lib/fiches-exam";

export default function SessionPageClient({
  params,
  searchParams,
  isOwner,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ mode?: string; themeId?: string; section?: string; count?: string; missed?: string; points?: string; grid?: string; branch?: string }>;
  isOwner: boolean;
}) {
  const { id: quizId } = use(params);
  const { mode: modeParam, themeId, section, count, missed, points, grid, branch } = use(searchParams);
  // mode=EXAM is "LE TEST": graded like a QCM session, see QuizSession's `exam`.
  // mode=SIMULATION is the "Simulateur d'examen": 8 exams, one per branch.
  // mode=FICHES is the "Examen fiches ImmoBase": the simulator formula on the
  // questions written from the presentation sheets.
  // mode=FICHES_DIFFICILE or FICHES_3: its other sets.
  const fiches = isFichesVariant(modeParam);
  // mode=BLANC is the "Test à blanc": 3 questions graded like LE TEST.
  const blanc = modeParam === "BLANC";
  const simulation = modeParam === "SIMULATION" || fiches;
  const exam = modeParam === "EXAM" || blanc || simulation;
  const mode = exam ? "QCM" : modeParam === "QCM" || modeParam === "REPONSE_LIBRE" ? modeParam : "ENTRAINEMENT";
  const onlyMissed = mode === "ENTRAINEMENT" && missed === "1";
  // Saved at the end of an exam, for the best grade shown next to each exam (lib/exam-results.ts).
  const examKind = !exam
    ? undefined
    : simulation
      ? `${fiches ? modeParam : "SIMULATION"}${branch ? `:${branch}` : ""}`
      : blanc
        ? "BLANC"
        : "TEST";

  const questionsParams = new URLSearchParams();
  if (simulation) {
    questionsParams.set(fiches ? "fiches" : "simulation", isFichesVariant(modeParam) ? FICHES_VARIANTS[modeParam].param : "1");
    // branch=<key>: a single branch of the simulator ("test individuel").
    if (branch) questionsParams.set("branch", branch);
  }
  else if (blanc) questionsParams.set("blanc", "1");
  else if (exam) questionsParams.set("exam", "1");
  else if (themeId) questionsParams.set("themeId", themeId);
  if (onlyMissed) questionsParams.set("status", "1");
  const questionsUrl = `/api/quizzes/${quizId}/questions${questionsParams.size ? `?${questionsParams.toString()}` : ""}`;
  const backParams = new URLSearchParams();
  if (themeId) backParams.set("chapter", themeId);
  if (points) backParams.set("points", points);
  if (grid) backParams.set("grid", grid);
  const backHref = `/quizzes/${quizId}${backParams.size ? `?${backParams.toString()}` : ""}`;

  return (
    <QuizSession
      mode={mode}
      questionsUrl={questionsUrl}
      attemptsUrl="/api/attempts"
      backHref={backHref}
      section={section}
      count={count ? Number(count) : undefined}
      onlyMissed={onlyMissed}
      exam={exam}
      simulation={simulation}
      examKind={examKind}
      examResultsUrl={`/api/quizzes/${quizId}/exam-results`}
      allowComment={!exam}
      quizId={isOwner ? quizId : undefined}
    />
  );
}
