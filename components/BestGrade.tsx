// Best grade obtained on an exam, shown next to it to give a target to beat.
export default function BestGrade({ grade, decimals = 1, compact = false }: { grade?: number; decimals?: number; compact?: boolean }) {
  if (grade === undefined) {
    return compact ? null : <span className="qz-best-grade is-empty">Pas encore de note</span>;
  }
  const level = grade >= 5 ? "is-good" : grade >= 4 ? "is-ok" : "is-low";
  return (
    <span className={`qz-best-grade ${level}`} title="Meilleure note obtenue">
      🏆 {compact ? "" : "Meilleure note : "}
      {grade.toFixed(decimals)}
    </span>
  );
}
