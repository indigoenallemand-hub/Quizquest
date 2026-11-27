// "Simulateur d'examen": the ImmoBase exam as 8 separate exams (one per
// branch), each with its own number of questions and its own Swiss grade.
// Passed when the average of the branch grades is at least 4 and no branch is
// below 3. Breakdown from "Immobase_260_questions.xlsx" (260 questions).

import { allocate, EXAM_DURATION_MS, shuffle } from "@/lib/exam";

export interface SimulationBranchDef {
  key: string;
  label: string;
  matieres: string[];
  questions: number;
  matches: (normalizedTitle: string) => boolean;
}

export const SIMULATION_PASS_AVERAGE = 4;
export const SIMULATION_MIN_BRANCH_GRADE = 3;

const normalize = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

// Matched in this order (first match wins): "état des lieux" and "frais
// accessoires" are tested before the generic "bail" rule of branch 3.
// The keywords already cover the chapters not yet in the database
// (développement durable, fiscalité, économie immobilière, estimation,
// presse & internet...): they join their branch as soon as they're added.
export const SIMULATION_BRANCHES: SimulationBranchDef[] = [
  {
    key: "gerance-administration",
    label: "Gérance et administration",
    matieres: ["Mandat locatif et propriétaire", "Administration PPE", "Coopératives"],
    questions: 60,
    matches: (t) => /mandat|\bppe\b|propriete par etages|cooperative/.test(t),
  },
  {
    key: "gerance-technique",
    label: "Gérance technique",
    matieres: ["Gestion technique", "Conciergerie", "Assurances", "Développement durable", "État des lieux"],
    questions: 60,
    matches: (t) =>
      /gerance technique|gestion technique|concierg|assurance|developpement durable|durabilite|etat des lieux/.test(t),
  },
  {
    key: "comptabilite-fiscalite",
    label: "Comptabilité et fiscalité",
    matieres: ["Décompte des charges", "Gestion financière", "Fiscalité immobilière"],
    questions: 25,
    matches: (t) => /decompte|frais accessoires|chauffage|gestion financiere|comptab|fiscal|impot/.test(t),
  },
  {
    key: "contrat-bail",
    label: "Contrat de bail",
    matieres: ["Rédaction du bail", "Résiliation du contrat de bail", "Thèmes divers du droit du bail"],
    questions: 35,
    matches: (t) => /\bbail\b/.test(t),
  },
  {
    key: "juridique",
    label: "Connaissances juridiques générales",
    matieres: ["Connaissances juridiques générales", "Registre foncier", "Contentieux et poursuites"],
    questions: 15,
    matches: (t) => /juridique|registre foncier|contentieux|poursuite/.test(t),
  },
  {
    key: "economie",
    label: "Économie immobilière",
    matieres: ["Économie immobilière", "Financement et crédit immobilier"],
    questions: 20,
    matches: (t) => /economi|financement|credit/.test(t),
  },
  {
    key: "courtage",
    label: "Courtage",
    matieres: ["Courtage immobilier", "Estimation immobilière", "Acte de vente et droit du courtage"],
    questions: 25,
    matches: (t) => /courtage|estimation|acte de vente/.test(t),
  },
  {
    key: "communication",
    label: "Relation et communication",
    matieres: ["Communication", "Image, presse et internet"],
    questions: 20,
    matches: (t) => /communication|presse|internet|\bimage\b|relation/.test(t),
  },
];

// Display order of the 8 exams (as in the Excel file). Matching order above
// differs only so that the generic "bail" rule comes after the specific ones.
export const SIMULATION_DISPLAY_ORDER = [
  "gerance-administration",
  "gerance-technique",
  "contrat-bail",
  "comptabilite-fiscalite",
  "juridique",
  "economie",
  "courtage",
  "communication",
];

export function branchOfTitle(title: string): SimulationBranchDef | undefined {
  const t = normalize(title);
  return SIMULATION_BRANCHES.find((b) => b.matches(t));
}

export interface SimulationChapter<Q> {
  themeId: string;
  title: string;
  parentThemeId: string | null;
  questions: Q[];
}

// What the client gets for each branch: `count` is the number of questions
// actually drawn (0 while the branch has no chapter in the database yet).
export interface SimulationBranchInfo {
  key: string;
  label: string;
  matieres: string[];
  planned: number;
  count: number;
}

// Draws each branch's questions. Within a branch every subject (a chapter
// plus its level-2 chapters) gets an equal share, topped up by the others
// when it hasn't enough questions.
// The full simulation lasts EXAM_DURATION_MS; a single branch played on its
// own ("test individuel") gets the same time per question, rounded up to the
// minute.
export function simulationDurationMs(plannedQuestions: number): number {
  const total = SIMULATION_BRANCHES.reduce((s, b) => s + b.questions, 0);
  return Math.ceil((EXAM_DURATION_MS * plannedQuestions) / total / 60_000) * 60_000;
}

export function isSimulationBranch(key: string): boolean {
  return SIMULATION_BRANCHES.some((b) => b.key === key);
}

// `onlyBranch`: draws just that branch, for a "test individuel".
export function drawSimulation<Q>(chapters: SimulationChapter<Q>[], onlyBranch?: string): {
  branches: SimulationBranchInfo[];
  questions: Map<string, Q[]>;
} {
  const titleById = new Map(chapters.map((c) => [c.themeId, c.title]));
  // branch key -> subject root id -> questions
  const subjects = new Map<string, Map<string, Q[]>>();

  for (const chapter of chapters) {
    if (chapter.questions.length === 0) continue;
    const parentTitle = chapter.parentThemeId ? titleById.get(chapter.parentThemeId) : undefined;
    const branch = (parentTitle && branchOfTitle(parentTitle)) || branchOfTitle(chapter.title);
    if (!branch) continue;
    const rootId = (parentTitle && chapter.parentThemeId) || chapter.themeId;
    const bySubject = subjects.get(branch.key) ?? new Map<string, Q[]>();
    bySubject.set(rootId, [...(bySubject.get(rootId) ?? []), ...chapter.questions]);
    subjects.set(branch.key, bySubject);
  }

  const questions = new Map<string, Q[]>();
  const keys = onlyBranch ? SIMULATION_DISPLAY_ORDER.filter((k) => k === onlyBranch) : SIMULATION_DISPLAY_ORDER;
  const branches = keys.map((key) => {
    const def = SIMULATION_BRANCHES.find((b) => b.key === key)!;
    const pools = [...(subjects.get(key)?.values() ?? [])];
    const counts = allocate(
      def.questions,
      pools.map(() => 1),
      pools.map((p) => p.length)
    );
    const drawn = shuffle(pools.flatMap((p, i) => shuffle(p).slice(0, counts[i])));
    questions.set(key, drawn);
    return { key, label: def.label, matieres: def.matieres, planned: def.questions, count: drawn.length };
  });

  return { branches, questions };
}

// Branch grade: Swiss scale (correct / total × 5 + 1) rounded to the half point.
export function branchGrade(correct: number, total: number): number {
  if (total <= 0) return 1;
  return Math.round(((correct / total) * 5 + 1) * 2) / 2;
}
