import Link from "next/link";
import { EXAM_DURATION_MS } from "@/lib/exam";
import { SIMULATION_BRANCHES, SIMULATION_MIN_BRANCH_GRADE, SIMULATION_PASS_AVERAGE } from "@/lib/simulation";

// "Simulateur d'examen" entry point, shown under "LE TEST".
export default function SimulationLauncher({ href }: { href: string }) {
  const total = SIMULATION_BRANCHES.reduce((s, b) => s + b.questions, 0);
  return (
    <div className="qz-exam-launcher">
      <div>
        <strong className="qz-exam-launcher-title">SIMULATEUR D&apos;EXAMEN</strong>
        <p className="qz-exam-launcher-text">
          {SIMULATION_BRANCHES.length} examens à la suite ({total} questions) en {EXAM_DURATION_MS / 3_600_000} heures
          maximum. À la fin, une note par branche et la moyenne : réussi avec au moins {SIMULATION_PASS_AVERAGE} de moyenne
          et aucune branche sous {SIMULATION_MIN_BRANCH_GRADE}.
        </p>
      </div>
      <Link href={href} className="qz-btn-primary qz-exam-launcher-btn">
        Lancer la simulation
      </Link>
    </div>
  );
}
