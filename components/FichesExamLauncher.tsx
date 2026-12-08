import Link from "next/link";
import BestGrade from "@/components/BestGrade";
import { EXAM_DURATION_MS } from "@/lib/exam";
import { SIMULATION_BRANCHES, SIMULATION_DISPLAY_ORDER, SIMULATION_MIN_BRANCH_GRADE, SIMULATION_PASS_AVERAGE } from "@/lib/simulation";
import { FICHES_PLAN, FICHES_TOTAL, fichesDurationMs, type FichesVariant } from "@/lib/fiches-exam";

function formatMinutes(ms: number): string {
  const minutes = Math.round(ms / 60_000);
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h > 0 ? `${h} h${m > 0 ? ` ${String(m).padStart(2, "0")}` : ""}` : `${m} min`;
}

// "Examen fiches ImmoBase" entry point, shown under the simulator: the full
// exam (8 branches in a row) or a single branch.
// `best`: best grade per exam kind (lib/exam-results.ts), shown next to each exam.
// `variant`: the original set or its harder one (FICHES_DIFFICILE).
export default function FichesExamLauncher({
  href,
  best = {},
  variant = "FICHES",
}: {
  href: string;
  best?: Record<string, number>;
  variant?: FichesVariant;
}) {
  const hard = variant === "FICHES_DIFFICILE";
  const branches = SIMULATION_DISPLAY_ORDER.map((k) => SIMULATION_BRANCHES.find((b) => b.key === k)!);
  return (
    <div className="qz-exam-launcher">
      <div>
        <strong className="qz-exam-launcher-title">EXAMEN FICHES IMMOBASE{hard ? " – DIFFICILE" : ""}</strong>
        <p className="qz-exam-launcher-text">
          {hard
            ? "Version plus difficile : questions à 3 choix plus pointues sur les fiches de présentation ImmoBase, dont certaines posées à la négative."
            : "Questions à 3 choix tirées des fiches de présentation ImmoBase (questions principales et bonus)."}{" "}
          {SIMULATION_BRANCHES.length} examens à la suite ({FICHES_TOTAL} questions) en {EXAM_DURATION_MS / 3_600_000}{" "}
          heures maximum : réussi avec au moins {SIMULATION_PASS_AVERAGE} de moyenne et aucune branche sous{" "}
          {SIMULATION_MIN_BRANCH_GRADE}. Ou une seule branche, avec le même temps par question.
        </p>
      </div>
      <BestGrade grade={best[variant]} decimals={2} />
      <Link href={href} className="qz-btn-primary qz-exam-launcher-btn">
        Lancer l&apos;examen fiches{hard ? " difficile" : ""}
      </Link>
      <ul className="qz-sim-pick">
        {branches.map((b) => (
          <li key={b.key}>
            <Link href={`${href}&branch=${b.key}`} className="qz-sim-pick-item">
              <span className="qz-sim-pick-label">{b.label}</span>
              <span className="qz-sim-pick-side">
                <span className="qz-sim-pick-meta">
                  {FICHES_PLAN[b.key]} questions · {formatMinutes(fichesDurationMs(FICHES_PLAN[b.key]))}
                </span>
                <BestGrade grade={best[`${variant}:${b.key}`]} compact />
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
