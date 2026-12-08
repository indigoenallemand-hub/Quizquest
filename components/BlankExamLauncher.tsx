import Link from "next/link";
import BestGrade from "@/components/BestGrade";
import { BLANK_DURATION_MS } from "@/lib/blank-exam";

// "Test à blanc" entry point, shown under the other exams.
// `best`: best grade obtained so far, shown next to the exam.
export default function BlankExamLauncher({ href, count, best }: { href: string; count: number; best?: number }) {
  return (
    <div className="qz-exam-launcher">
      <div>
        <strong className="qz-exam-launcher-title">TEST À BLANC</strong>
        <p className="qz-exam-launcher-text">
          {count} questions à 3 choix, {BLANK_DURATION_MS / 60_000} minutes maximum, note suisse de 1 à 6 : un essai
          rapide du fonctionnement des examens.
        </p>
      </div>
      <BestGrade grade={best} />
      <Link href={href} className="qz-btn-primary qz-exam-launcher-btn">
        Faire le test à blanc
      </Link>
    </div>
  );
}
