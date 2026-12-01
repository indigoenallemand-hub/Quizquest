import Link from "next/link";
import BestGrade from "@/components/BestGrade";
import { EXAM_DURATION_MS } from "@/lib/exam";
import {
  SIMULATION_BRANCHES,
  SIMULATION_DISPLAY_ORDER,
  SIMULATION_MIN_BRANCH_GRADE,
  SIMULATION_PASS_AVERAGE,
  simulationDurationMs,
} from "@/lib/simulation";

function formatMinutes(ms: number): string {
  const minutes = Math.round(ms / 60_000);
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h > 0 ? `${h} h${m > 0 ? ` ${String(m).padStart(2, "0")}` : ""}` : `${m} min`;
}

// "Simulateur d'examen" entry point, shown under "LE TEST", followed by the
// "test individuel": one branch of the simulator on its own.
// `best`: best grade per exam kind (lib/exam-results.ts), shown next to each exam.
export default function SimulationLauncher({ href, best = {} }: { href: string; best?: Record<string, number> }) {
  const total = SIMULATION_BRANCHES.reduce((s, b) => s + b.questions, 0);
  const branches = SIMULATION_DISPLAY_ORDER.map((k) => SIMULATION_BRANCHES.find((b) => b.key === k)!);
  return (
    <>
      <div className="qz-exam-launcher">
        <div>
          <strong className="qz-exam-launcher-title">SIMULATEUR D&apos;EXAMEN</strong>
          <p className="qz-exam-launcher-text">
            {SIMULATION_BRANCHES.length} examens à la suite ({total} questions) en {EXAM_DURATION_MS / 3_600_000} heures
            maximum. À la fin, une note par branche et la moyenne : réussi avec au moins {SIMULATION_PASS_AVERAGE} de
            moyenne et aucune branche sous {SIMULATION_MIN_BRANCH_GRADE}.
          </p>
        </div>
        <BestGrade grade={best["SIMULATION"]} decimals={2} />
        <Link href={href} className="qz-btn-primary qz-exam-launcher-btn">
          Lancer la simulation
        </Link>
      </div>

      <div className="qz-exam-launcher">
        <div>
          <strong className="qz-exam-launcher-title">TEST INDIVIDUEL</strong>
          <p className="qz-exam-launcher-text">
            Une seule branche du simulateur, avec le même temps par question. Réussi avec une note d&apos;au moins{" "}
            {SIMULATION_PASS_AVERAGE}.
          </p>
        </div>
        <ul className="qz-sim-pick">
          {branches.map((b) => (
            <li key={b.key}>
              <Link href={`${href}&branch=${b.key}`} className="qz-sim-pick-item">
                <span className="qz-sim-pick-label">{b.label}</span>
                <span className="qz-sim-pick-side">
                  <span className="qz-sim-pick-meta">
                    {b.questions} questions · {formatMinutes(simulationDurationMs(b.questions))}
                  </span>
                  <BestGrade grade={best[`SIMULATION:${b.key}`]} compact />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}
