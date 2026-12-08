// "Examen fiches ImmoBase": the simulator formula (8 exams, one per branch,
// a Swiss grade per branch, passed with an average of at least 4 and no
// branch under 3), drawn from the 600 three-choice questions written from the
// ImmoBase presentation sheets ("Immobase_400_questions.xlsx": 400 main
// questions + 200 bonus).
//
// Those questions live in their own themes, linked to no quiz (so they never
// show up as chapters, in LE TEST or in the simulator). Each theme is one
// subject ("matière") and its description carries the marker
// `examen-fiches:<quizId>:<branchKey>`; each question's section says whether
// it is a main question or a bonus one.

import { EXAM_DURATION_MS, shuffle } from "@/lib/exam";
import { SIMULATION_BRANCHES, SIMULATION_DISPLAY_ORDER, type SimulationBranchInfo } from "@/lib/simulation";

export const FICHES_MARKER = "examen-fiches";
export const FICHES_SECTION_MAIN = "Principale";
export const FICHES_SECTION_BONUS = "Bonus";

// Second, harder set ("Examen fiches ImmoBase – difficile", 400 questions,
// some asked in the negative), same formula, its own marker and exam kind.
export const FICHES_HARD_MARKER = "examen-fiches-difficile";
export type FichesVariant = "FICHES" | "FICHES_DIFFICILE";
export const FICHES_VARIANTS: FichesVariant[] = ["FICHES", "FICHES_DIFFICILE"];
export const isFichesVariant = (v: string | null | undefined): v is FichesVariant => v === "FICHES" || v === "FICHES_DIFFICILE";

export const fichesMarkerPrefix = (quizId: string, variant: FichesVariant = "FICHES") =>
  `${variant === "FICHES_DIFFICILE" ? FICHES_HARD_MARKER : FICHES_MARKER}:${quizId}:`;

// Questions per branch: the 280-question breakdown of the Excel file.
export const FICHES_PLAN: Record<string, number> = {
  "gerance-administration": 60,
  "gerance-technique": 60,
  "contrat-bail": 60,
  "comptabilite-fiscalite": 20,
  juridique: 15,
  economie: 20,
  courtage: 25,
  communication: 20,
};
export const FICHES_TOTAL = Object.values(FICHES_PLAN).reduce((s, n) => s + n, 0);

// Share of each branch drawn from the main questions, the rest from the bonus ones.
const MAIN_SHARE = 3 / 4;

// The whole exam lasts EXAM_DURATION_MS; one branch on its own gets the same
// time per question, rounded up to the minute.
export function fichesDurationMs(plannedQuestions: number): number {
  return Math.ceil((EXAM_DURATION_MS * plannedQuestions) / FICHES_TOTAL / 60_000) * 60_000;
}

export function isFichesBranch(key: string): boolean {
  return key in FICHES_PLAN;
}

export interface FichesTheme<Q extends { section: string | null }> {
  title: string;
  description: string | null;
  questions: Q[];
}

export function drawFichesExam<Q extends { section: string | null }>(
  themes: FichesTheme<Q>[],
  onlyBranch?: string
): { branches: SimulationBranchInfo[]; questions: Map<string, Q[]>; durationMs: number } {
  const byBranch = new Map<string, { matieres: string[]; main: Q[]; bonus: Q[] }>();
  for (const theme of themes) {
    const key = theme.description?.split(":")[2];
    if (!key || !isFichesBranch(key)) continue;
    const entry = byBranch.get(key) ?? { matieres: [], main: [], bonus: [] };
    entry.matieres.push(theme.title);
    for (const q of theme.questions) (q.section === FICHES_SECTION_BONUS ? entry.bonus : entry.main).push(q);
    byBranch.set(key, entry);
  }

  const keys = onlyBranch ? SIMULATION_DISPLAY_ORDER.filter((k) => k === onlyBranch) : SIMULATION_DISPLAY_ORDER;
  const questions = new Map<string, Q[]>();
  const branches = keys.map((key) => {
    const def = SIMULATION_BRANCHES.find((b) => b.key === key)!;
    const planned = FICHES_PLAN[key];
    const pool = byBranch.get(key) ?? { matieres: [], main: [], bonus: [] };
    // 3/4 main questions, 1/4 bonus, each side topping up the other when short.
    let mainCount = Math.min(pool.main.length, Math.round(planned * MAIN_SHARE));
    const bonusCount = Math.min(pool.bonus.length, planned - mainCount);
    mainCount = Math.min(pool.main.length, planned - bonusCount);
    const drawn = shuffle([...shuffle(pool.main).slice(0, mainCount), ...shuffle(pool.bonus).slice(0, bonusCount)]);
    questions.set(key, drawn);
    return {
      key,
      label: def.label,
      matieres: pool.matieres.length > 0 ? pool.matieres : def.matieres,
      planned,
      count: drawn.length,
    };
  });

  const durationMs = onlyBranch ? fichesDurationMs(branches[0]?.planned ?? 0) : EXAM_DURATION_MS;
  return { branches, questions, durationMs };
}
