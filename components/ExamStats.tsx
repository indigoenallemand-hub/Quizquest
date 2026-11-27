// Result-screen charts for "LE TEST" and the "Simulateur d'examen":
// a radar of the grade per branch, and the average answer time per theme.

const MIN_GRADE = 1;
const MAX_GRADE = 6;

export interface RadarItem {
  key: string;
  label: string;
  grade: number;
  correct: number;
  count: number;
}

// Splits a label on spaces into lines of about `max` characters.
function wrap(label: string, max = 14): string[] {
  const lines: string[] = [];
  for (const word of label.split(" ")) {
    const last = lines[lines.length - 1];
    if (last && (last + " " + word).length <= max) lines[lines.length - 1] = `${last} ${word}`;
    else lines.push(word);
  }
  return lines;
}

// Grade per branch on a 1-6 radial scale, with the pass mark (4) dashed.
// Needs at least 3 branches to draw a polygon.
export function BranchRadar({ items, passGrade }: { items: RadarItem[]; passGrade: number }) {
  if (items.length < 3) return null;
  const size = 420;
  const c = size / 2;
  const radius = 132;
  const angle = (i: number) => -Math.PI / 2 + (i * 2 * Math.PI) / items.length;
  const r = (grade: number) => (radius * (Math.min(MAX_GRADE, Math.max(MIN_GRADE, grade)) - MIN_GRADE)) / (MAX_GRADE - MIN_GRADE);
  const point = (i: number, dist: number) => [c + dist * Math.cos(angle(i)), c + dist * Math.sin(angle(i))] as const;
  const ring = (grade: number) => items.map((_, i) => point(i, r(grade)).join(",")).join(" ");
  const shape = items.map((it, i) => point(i, r(it.grade)).join(",")).join(" ");

  return (
    <figure className="qz-radar">
      <figcaption className="qz-radar-title">Note par branche</figcaption>
      <svg
        viewBox={`0 0 ${size} ${size}`}
        className="qz-radar-svg"
        role="img"
        aria-label={`Note par branche : ${items.map((it) => `${it.label} ${it.grade.toFixed(1)}`).join(", ")}`}
      >
        {[2, 3, 5, 6].map((g) => (
          <polygon key={g} points={ring(g)} className="qz-radar-ring" />
        ))}
        <polygon points={ring(passGrade)} className="qz-radar-ring qz-radar-pass" />
        {items.map((_, i) => {
          const [x, y] = point(i, radius);
          return <line key={i} x1={c} y1={c} x2={x} y2={y} className="qz-radar-spoke" />;
        })}
        {[2, 4, 6].map((g) => (
          <text key={g} x={c + 4} y={c - r(g) - 3} className="qz-radar-scale">
            {g}
          </text>
        ))}

        <polygon points={shape} className="qz-radar-shape" />

        {items.map((it, i) => {
          const [x, y] = point(i, r(it.grade));
          const [lx, ly] = point(i, radius + 22);
          const cos = Math.cos(angle(i));
          const anchor = Math.abs(cos) < 0.2 ? "middle" : cos > 0 ? "start" : "end";
          const lines = wrap(it.label);
          // The label block (name lines + grade) sits above the point at the
          // top, below it at the bottom, and is centred on it at the sides.
          const sin = Math.sin(angle(i));
          const blockHeight = lines.length * 13 + 14;
          const startY = sin < -0.3 ? ly - blockHeight + 13 : sin > 0.3 ? ly + 6 : ly - blockHeight / 2 + 10;
          return (
            <g key={it.key} className="qz-radar-point">
              <circle cx={x} cy={y} r={14} className="qz-radar-hit">
                <title>{`${it.label} : ${it.grade.toFixed(1)} (${it.correct} / ${it.count})`}</title>
              </circle>
              <circle cx={x} cy={y} r={4.5} className="qz-radar-dot" />
              <text x={lx} y={startY} textAnchor={anchor} className="qz-radar-label">
                {lines.map((line, k) => (
                  <tspan key={k} x={lx} dy={k === 0 ? 0 : 13}>
                    {line}
                  </tspan>
                ))}
                <tspan x={lx} dy={14} className="qz-radar-value">
                  {it.grade.toFixed(1)}
                </tspan>
              </text>
            </g>
          );
        })}
      </svg>
      <p className="qz-radar-note">Centre = 1, bord = 6. Le trait pointillé marque la note de réussite ({passGrade}).</p>
    </figure>
  );
}

export interface TimedAnswer {
  themeTitle?: string;
  seconds: number;
  isCorrect: boolean;
}

// m:ss
function formatSeconds(total: number): string {
  const s = Math.max(0, Math.round(total));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

// Average answer time per question of each theme (time from the question
// appearing to the answer), slowest theme first.
export function ThemeTimes({ answers }: { answers: TimedAnswer[] }) {
  const byTheme = new Map<string, { total: number; count: number; correct: number }>();
  for (const a of answers) {
    const key = a.themeTitle || "Sans thème";
    const t = byTheme.get(key) ?? { total: 0, count: 0, correct: 0 };
    t.total += a.seconds;
    t.count += 1;
    if (a.isCorrect) t.correct += 1;
    byTheme.set(key, t);
  }
  const rows = [...byTheme.entries()]
    .map(([title, t]) => ({ title, average: t.total / t.count, count: t.count, correct: t.correct }))
    .sort((a, b) => b.average - a.average);
  if (rows.length === 0) return null;
  const longest = Math.max(...rows.map((r) => r.average));

  return (
    <div className="qz-theme-times">
      <h2 className="qz-radar-title">Temps moyen de réponse par thème</h2>
      <table className="qz-sim-table">
        <thead>
          <tr>
            <th>Thème</th>
            <th className="qz-sim-num">Bonnes</th>
            <th className="qz-sim-num">Temps moyen</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.title}>
              <td>
                {row.title}
                <span className="qz-time-bar" aria-hidden="true">
                  <span style={{ width: `${(row.average / longest) * 100}%` }} />
                </span>
              </td>
              <td className="qz-sim-num">
                {row.correct} / {row.count}
              </td>
              <td className="qz-sim-num">{formatSeconds(row.average)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="qz-radar-note">
        Temps entre l&apos;affichage de la question et la réponse, sur les questions répondues. Du plus lent au plus rapide.
      </p>
    </div>
  );
}
