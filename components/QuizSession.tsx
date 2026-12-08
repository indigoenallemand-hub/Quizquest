"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import Calculator from "@/components/Calculator";
import { BranchRadar, ThemeTimes, type RadarItem } from "@/components/ExamStats";
import type { QuestionStatus } from "@/lib/status-summary";
import { EXAM_DURATION_MS, swissGrade } from "@/lib/exam";
import {
  branchGrade,
  branchOfTitle,
  SIMULATION_DISPLAY_ORDER,
  SIMULATION_MIN_BRANCH_GRADE,
  SIMULATION_PASS_AVERAGE,
  simulationDurationMs,
  type SimulationBranchInfo,
} from "@/lib/simulation";

const LABELS = ["A", "B", "C", "D", "E", "F", "G", "H"];

// Colour of a Swiss grade: green from 5, orange from 4, red below.
function gradeColor(grade: number): string {
  return grade >= 5 ? "var(--qz-success)" : grade >= 4 ? "var(--qz-warning)" : "var(--qz-error)";
}

// h:mm:ss above an hour, m:ss below.
function formatDuration(totalSeconds: number): string {
  const s = Math.max(0, Math.round(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
}

function shuffleArray<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

type Mode = "ENTRAINEMENT" | "QCM" | "REPONSE_LIBRE";

type PublicQuestion =
  | { id: string; type: "QCM_SIMPLE"; section: string | null; enonce: string; propositions: string[]; themeId?: string; themeTitle?: string }
  | { id: string; type: "QCM_MULTIPLE"; section: string | null; enonce: string; propositions: string[]; themeId?: string; themeTitle?: string }
  | { id: string; type: "DATE"; section: string | null; enonce: string; themeId?: string; themeTitle?: string }
  | { id: string; type: "ORDRE"; section: string | null; enonce: string; elements: string[]; themeId?: string; themeTitle?: string }
  | {
      id: string;
      type: "CALCUL";
      section: string | null;
      enonce: string;
      variables: Record<string, number>;
      uniteReponse: string | null;
      arrondiReponse: number;
      themeId?: string;
      themeTitle?: string;
    };

type ThemeBlock = { id: string; title: string; questions: (PublicQuestion & { status?: QuestionStatus })[] };

// branchKey: the simulator's exam (branch) the question belongs to.
type SessionQuestion = PublicQuestion & { status?: QuestionStatus; branchKey?: string };

interface AttemptResult {
  isCorrect: boolean;
  feedback?: string;
  correctAnswerText?: string;
  correctChoices?: string[];
  newlyEarnedBadges?: string[];
  error?: string;
}

interface AnsweredRecord {
  question: string;
  selectedText: string;
  correctText: string;
  isCorrect: boolean;
  branchKey?: string;
  themeTitle?: string;
  // Time from the question appearing to the answer.
  seconds: number;
}

export default function QuizSession({
  mode,
  questionsUrl,
  attemptsUrl,
  backHref,
  section,
  count,
  onlyMissed,
  quizId,
  allowComment = true,
  onComplete,
  deadline,
  exam = false,
  simulation = false,
  examKind,
  examResultsUrl,
}: {
  mode: Mode;
  questionsUrl: string;
  attemptsUrl: string;
  backHref: string;
  section?: string;
  count?: number;
  // Draws the unanswered and wrongly answered questions first; when there
  // are fewer of them than `count`, the series is topped up with questions
  // already answered correctly. Needs `questionsUrl` to request statuses.
  onlyMissed?: boolean;
  quizId?: string;
  allowComment?: boolean;
  // When set, finishing the series calls this instead of showing the result
  // screen (used by duel rounds, whose results come from the duel itself).
  onComplete?: () => void;
  // Epoch ms at which the series ends on its own (duel rounds): shown as a
  // countdown, and reaching it ends the series like answering the last question.
  deadline?: number;
  // "LE TEST": a 3-hour countdown starting once the questions are loaded, the
  // average time per answer, and a Swiss grade (1-6) on the result screen.
  // Each answer is still corrected right away, like a regular session.
  exam?: boolean;
  // "Simulateur d'examen" (needs `exam`): the 8 branches are played one after
  // the other in server order within the same 3-hour limit, with a short
  // "next exam" screen between two branches; every branch's grade is only
  // shown on the final result screen.
  simulation?: boolean;
  // Exam kind (lib/exam-results.ts) and where to save the result when the exam ends.
  examKind?: string;
  examResultsUrl?: string;
}) {
  const [sessionId] = useState(() => (mode === "ENTRAINEMENT" ? undefined : crypto.randomUUID()));
  const [questions, setQuestions] = useState<SessionQuestion[] | null>(null);
  const [branches, setBranches] = useState<SimulationBranchInfo[]>([]);
  // Time limit sent by the server (the "Examen fiches" has its own breakdown).
  const [serverDurationMs, setServerDurationMs] = useState<number | null>(null);
  // Simulator: true while the "exam N finished" screen is shown between two branches.
  const [intermission, setIntermission] = useState(false);
  const [loading, setLoading] = useState(true);
  const [index, setIndex] = useState(0);
  const [result, setResult] = useState<AttemptResult | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [score, setScore] = useState(0);
  const [earnedBadges, setEarnedBadges] = useState<string[]>([]);
  const [answers, setAnswers] = useState<AnsweredRecord[]>([]);
  const [showReview, setShowReview] = useState(false);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [endedAt, setEndedAt] = useState<number | null>(null);
  const [endedEarly, setEndedEarly] = useState(false);

  const [selectedSingle, setSelectedSingle] = useState("");
  const [selectedMultiple, setSelectedMultiple] = useState<string[]>([]);
  const [dateValue, setDateValue] = useState("");
  const [numberValue, setNumberValue] = useState("");
  const [freeText, setFreeText] = useState("");
  const [comment, setComment] = useState("");
  // ORDRE: the player's current arrangement, keyed by question so it resets
  // to the server-shuffled order whenever a new question comes up.
  const [orderState, setOrderState] = useState<{ id: string; items: string[] } | null>(null);
  const [dragIndex, setDragIndex] = useState<number | null>(null);

  useEffect(() => {
    fetch(questionsUrl)
      .then((res) => res.json())
      .then((data: { themes: ThemeBlock[]; branches?: SimulationBranchInfo[]; durationMs?: number }) => {
        if (simulation) {
          // Already drawn and shuffled per branch by the server: keep the branch order.
          setQuestions(data.themes.flatMap((t) => t.questions.map((q) => ({ ...q, branchKey: t.id }))));
          setBranches(data.branches ?? []);
          if (data.durationMs) setServerDurationMs(data.durationMs);
          // Opens on the "first exam" screen.
          setIntermission(true);
          setLoading(false);
          setStartedAt(Date.now());
          return;
        }
        if (data.durationMs) setServerDurationMs(data.durationMs);
        let pool: SessionQuestion[] = data.themes.flatMap((t) => t.questions);
        if (section && section !== "all") pool = pool.filter((q) => q.section === section);
        pool = onlyMissed
          ? [...shuffleArray(pool.filter((q) => q.status !== "correct")), ...shuffleArray(pool.filter((q) => q.status === "correct"))]
          : shuffleArray(pool);
        if (count) pool = pool.slice(0, count);
        setQuestions(pool);
        setLoading(false);
        setStartedAt(Date.now());
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [questionsUrl]);

  const current = questions?.[index];

  // When the current question appeared on screen (reset on every new
  // question and when an intermission screen closes), for answer times.
  const shownAtRef = useRef(0);
  useEffect(() => {
    shownAtRef.current = Date.now();
  }, [index, intermission, loading]);

  // Shuffled + lettered (A/B/C...) choices for the current question. Stable
  // while the question is on screen (same order pre- and post-answer),
  // reshuffled whenever a new question comes up.
  const shuffledChoices = useMemo(() => {
    if (!current || (current.type !== "QCM_SIMPLE" && current.type !== "QCM_MULTIPLE")) return [];
    return shuffleArray(current.propositions).map((text, i) => ({ text, label: LABELS[i] ?? String(i + 1) }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current?.id]);

  const orderItems =
    current?.type === "ORDRE" ? (orderState?.id === current.id ? orderState.items : current.elements) : [];

  function moveOrderItem(from: number, to: number) {
    if (result || !current || to < 0 || to >= orderItems.length || from === to) return;
    const items = [...orderItems];
    const [moved] = items.splice(from, 1);
    items.splice(to, 0, moved);
    setOrderState({ id: current.id, items });
  }

  function submitOrder() {
    if (orderItems.length === 0) return;
    submitAnswer({ order: orderItems }, orderItems.map((el, i) => `${i + 1}. ${el}`).join(" ; "));
  }

  // A single branch of the simulator ("test individuel") gets the simulator's
  // time per question; the full simulation and "LE TEST" get EXAM_DURATION_MS.
  const singleBranch = simulation && branches.length === 1;
  const examDurationMs =
    serverDurationMs ?? (singleBranch ? simulationDurationMs(branches[0].planned) : EXAM_DURATION_MS);
  const effectiveDeadline =
    deadline ?? (exam && startedAt !== null ? startedAt + examDurationMs : undefined);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    // endedAt is set when the test is handed in: the clock stops there.
    if (effectiveDeadline === undefined || endedAt !== null) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [effectiveDeadline, endedAt]);
  const secondsLeft = effectiveDeadline === undefined ? null : Math.max(0, Math.ceil((effectiveDeadline - now) / 1000));

  const finished = (!!questions && index >= questions.length) || secondsLeft === 0 || endedEarly;
  useEffect(() => {
    if (finished && onComplete) onComplete();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [finished]);

  // Leaving the page mid-test loses it: ask the browser to confirm.
  useEffect(() => {
    if (!exam || finished || !questions) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [exam, finished, questions]);

  // Saves the finished exam once (best grade shown next to each exam).
  const resultSavedRef = useRef(false);
  useEffect(() => {
    if (!finished || !exam || !examKind || !examResultsUrl || !questions || questions.length === 0) return;
    if (resultSavedRef.current) return;
    resultSavedRef.current = true;
    let grade: number;
    let correct: number;
    let total: number;
    if (simulation) {
      const graded = branches
        .filter((b) => b.count > 0)
        .map((b) => ({ ...b, correct: answers.filter((a) => a.branchKey === b.key && a.isCorrect).length }));
      if (graded.length === 0) return;
      grade = graded.reduce((s, b) => s + branchGrade(b.correct, b.count), 0) / graded.length;
      correct = graded.reduce((s, b) => s + b.correct, 0);
      total = graded.reduce((s, b) => s + b.count, 0);
    } else {
      correct = score;
      total = questions.length;
      grade = swissGrade(score, total);
    }
    fetch(examResultsUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind: examKind, grade: Math.round(grade * 100) / 100, correct, total }),
    }).catch(() => {});
  }, [finished, exam, examKind, examResultsUrl, questions, simulation, branches, answers, score]);

  const timedOut = endedAt === null && secondsLeft === 0;
  const endTime = endedAt ?? (timedOut && effectiveDeadline !== undefined ? effectiveDeadline : now);
  const elapsedSeconds = startedAt === null ? 0 : Math.max(0, (endTime - startedAt) / 1000);
  const averageSeconds = answers.length > 0 ? elapsedSeconds / answers.length : null;

  function resetAnswerState() {
    setSelectedSingle("");
    setSelectedMultiple([]);
    setDateValue("");
    setNumberValue("");
    setFreeText("");
    setComment("");
    setResult(null);
  }

  async function submitAnswer(answer: unknown, selectedText: string) {
    if (!current || submitting) return;
    setSubmitting(true);
    const answeredAt = Date.now();

    const trimmedComment = comment.trim() || undefined;
    const body =
      mode === "REPONSE_LIBRE"
        ? {
            questionId: current.id,
            mode,
            sessionId,
            text: freeText,
            answer: current.type === "CALCUL" ? { variables: current.variables } : undefined,
            comment: trimmedComment,
          }
        : { questionId: current.id, mode, sessionId, answer, comment: trimmedComment };

    const res = await fetch(attemptsUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data: AttemptResult = await res.json();
    setSubmitting(false);
    setResult(data);
    if (data.isCorrect) setScore((s) => s + 1);
    if (data.newlyEarnedBadges?.length) {
      setEarnedBadges((prev) => [...prev, ...data.newlyEarnedBadges!]);
    }
    setAnswers((prev) => [
      ...prev,
      {
        question: current.enonce,
        selectedText,
        correctText: data.correctAnswerText ?? "",
        isCorrect: data.isCorrect,
        branchKey: current.branchKey,
        themeTitle: current.themeTitle,
        seconds: Math.max(0, (answeredAt - shownAtRef.current) / 1000),
      },
    ]);
  }

  function selectSingle(proposition: string) {
    if (result) return;
    setSelectedSingle(proposition);
    submitAnswer({ selected: proposition }, proposition);
  }

  function toggleMultiple(proposition: string) {
    if (result) return;
    setSelectedMultiple((prev) => (prev.includes(proposition) ? prev.filter((p) => p !== proposition) : [...prev, proposition]));
  }

  function submitMultiple() {
    if (selectedMultiple.length === 0) return;
    submitAnswer({ selected: selectedMultiple }, selectedMultiple.join(" ; "));
  }

  // Keyboard shortcuts: once a question is answered, Enter or Space goes to
  // the next one. For QCM, 1-9 or A-H pick the matching choice and Enter
  // validates a multiple-choice selection.
  useEffect(() => {
    if (!current) return;
    function onKeyDown(e: KeyboardEvent) {
      if (submitting || e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) return;

      if (intermission) {
        if ((e.key === "Enter" || e.key === " ") && !e.repeat) {
          e.preventDefault();
          setIntermission(false);
        }
        return;
      }
      if (result) {
        if ((e.key === "Enter" || e.key === " ") && !e.repeat) {
          // preventDefault also stops a focused button from firing its own click.
          e.preventDefault();
          next();
        }
        return;
      }
      if (mode === "REPONSE_LIBRE") return;
      if (e.key === "Enter" && current?.type === "ORDRE" && !e.repeat) {
        e.preventDefault();
        submitOrder();
        return;
      }
      if (shuffledChoices.length === 0) return;

      if (e.key === "Enter" && current?.type === "QCM_MULTIPLE") {
        e.preventDefault();
        submitMultiple();
        return;
      }

      const key = e.key.toUpperCase();
      let i = LABELS.indexOf(key);
      if (i === -1 && /^[1-9]$/.test(key)) i = Number(key) - 1;
      const choice = shuffledChoices[i];
      if (!choice) return;
      e.preventDefault();
      if (current?.type === "QCM_SIMPLE") selectSingle(choice.text);
      else if (current?.type === "QCM_MULTIPLE") toggleMultiple(choice.text);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  function submitDate() {
    if (!dateValue) return;
    submitAnswer({ date: dateValue }, dateValue);
  }

  function submitCalc() {
    if (current?.type !== "CALCUL" || numberValue.trim() === "") return;
    const unite = current.uniteReponse ? current.uniteReponse : "";
    submitAnswer({ value: Number(numberValue), variables: current.variables }, `${numberValue}${unite}`);
  }

  function submitFreeText() {
    if (freeText.trim() === "") return;
    submitAnswer(undefined, freeText);
  }

  function next() {
    if (exam && questions && index + 1 >= questions.length) setEndedAt(Date.now());
    if (simulation && questions && index + 1 < questions.length && questions[index + 1].branchKey !== current?.branchKey) {
      setIntermission(true);
    }
    resetAnswerState();
    setIndex((i) => i + 1);
  }

  if (loading || (finished && onComplete)) return <div className="qz-quiz-screen px-6 py-10">Chargement...</div>;
  if (!questions || questions.length === 0) {
    return <div className="qz-quiz-screen px-6 py-10">Aucune question disponible.</div>;
  }

  if (simulation && finished) {
    const results = branches
      .filter((b) => b.count > 0)
      .map((b) => {
        const correct = answers.filter((a) => a.branchKey === b.key && a.isCorrect).length;
        return { ...b, correct, grade: branchGrade(correct, b.count) };
      });
    const pending = branches.filter((b) => b.count === 0);
    const average = results.length > 0 ? results.reduce((s, r) => s + r.grade, 0) / results.length : 1;
    const worst = results.length > 0 ? Math.min(...results.map((r) => r.grade)) : 1;
    const averageOk = average >= SIMULATION_PASS_AVERAGE;
    const worstOk = worst >= SIMULATION_MIN_BRANCH_GRADE;
    // On its own, a branch is passed with a grade of at least 4.
    const passed = (singleBranch ? averageOk : averageOk && worstOk) && results.length > 0;
    const unanswered = questions.length - answers.length;
    const wrongAnswers = answers.filter((a) => !a.isCorrect);
    const labelOf = new Map(branches.map((b) => [b.key, b.label]));

    return (
      <div className="qz-quiz-screen px-6 py-10">
        <div className="qz-result-card" style={{ maxWidth: 680 }}>
          <div className="qz-result-emoji">{passed ? "🎓" : "📝"}</div>
          <h1 className="qz-result-title">{timedOut ? "Temps ecoule !" : singleBranch ? "Test termine !" : "Simulation terminee !"}</h1>

          <div className="qz-score-display" style={{ color: passed ? "var(--qz-success)" : "var(--qz-error)" }}>
            <span className="qz-score-fraction">
              {singleBranch ? `Note : ${average.toFixed(1)}` : `Moyenne : ${average.toFixed(2)}`}
            </span>
            <span className="qz-score-percent">{passed ? "Examen reussi" : "Examen echoue"}</span>
          </div>

          <div className="qz-sim-rules">
            {singleBranch ? (
              <span className="qz-sim-rule" style={{ color: averageOk ? "var(--qz-success)" : "var(--qz-error)" }}>
                {averageOk ? "✓" : "✗"} Note d&apos;au moins {SIMULATION_PASS_AVERAGE}
              </span>
            ) : (
            <>
            <span className="qz-sim-rule" style={{ color: averageOk ? "var(--qz-success)" : "var(--qz-error)" }}>
              {averageOk ? "✓" : "✗"} Moyenne d&apos;au moins {SIMULATION_PASS_AVERAGE} ({average.toFixed(2)})
            </span>
            <span className="qz-sim-rule" style={{ color: worstOk ? "var(--qz-success)" : "var(--qz-error)" }}>
              {worstOk ? "✓" : "✗"} Aucune branche sous {SIMULATION_MIN_BRANCH_GRADE} (plus basse : {worst.toFixed(1)})
            </span>
            </>
            )}
          </div>

          <table className="qz-sim-table">
            <thead>
              <tr>
                <th>Examen</th>
                <th className="qz-sim-num">Bonnes</th>
                <th className="qz-sim-num">Note</th>
              </tr>
            </thead>
            <tbody>
              {branches.map((b, i) => {
                const r = results.find((x) => x.key === b.key);
                return (
                  <tr key={b.key}>
                    <td>
                      {i + 1}. {b.label}
                      <span className="qz-sim-branch-sub">{b.matieres.join(" · ")}</span>
                    </td>
                    {r ? (
                      <>
                        <td className="qz-sim-num">
                          {r.correct} / {r.count}
                          {r.count < b.planned && <span className="qz-sim-branch-sub">prevu : {b.planned}</span>}
                        </td>
                        <td className="qz-sim-num qz-sim-grade" style={{ color: gradeColor(r.grade) }}>
                          {r.grade.toFixed(1)}
                        </td>
                      </>
                    ) : (
                      <td colSpan={2} className="qz-sim-num qz-sim-pending">
                        pas encore de questions
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>

          <p className="qz-result-message" style={{ fontSize: "0.8125rem" }}>
            {singleBranch
              ? "Note = bonnes / questions x 5 + 1, arrondie au dixieme."
              : "Note de chaque branche = bonnes / questions x 5 + 1, arrondie au dixieme. Note finale = moyenne des branches."}
          </p>

          {!singleBranch && <BranchRadar items={results} passGrade={SIMULATION_PASS_AVERAGE} />}

          {pending.length > 0 && (
            <div className="qz-sim-warning">
              {singleBranch ? "Pas encore de questions dans le quiz pour :" : "Simulation incomplete, exclu de la moyenne faute de questions dans le quiz :"}{" "}
              {pending.map((b) => b.label).join(", ")}.
            </div>
          )}

          <div className="qz-result-stats">
            <div className="qz-stat">
              <span className="qz-stat-value">{formatDuration(elapsedSeconds)}</span>
              <span className="qz-stat-label">Temps utilise (max {formatDuration(examDurationMs / 1000)})</span>
            </div>
            <div className="qz-stat">
              <span className="qz-stat-value">{averageSeconds === null ? "-" : formatDuration(averageSeconds)}</span>
              <span className="qz-stat-label">Temps moyen par question</span>
            </div>
            {unanswered > 0 && (
              <div className="qz-stat">
                <span className="qz-stat-value">{unanswered}</span>
                <span className="qz-stat-label">Sans reponse (comptees fausses)</span>
              </div>
            )}
          </div>

          <ThemeTimes answers={answers} />

          {wrongAnswers.length > 0 && (
            <div style={{ width: "100%", display: "flex", flexDirection: "column", gap: "1rem" }}>
              <button type="button" className="qz-btn-secondary" onClick={() => setShowReview((v) => !v)}>
                {showReview ? "Masquer" : "Revoir"} les {wrongAnswers.length} mauvaises reponses
              </button>
              {showReview && (
                <div className="qz-review-list">
                  {wrongAnswers.map((a, i) => (
                    <div key={i} className="qz-review-item">
                      {a.branchKey && <span className="qz-sim-branch-sub">{labelOf.get(a.branchKey)}</span>}
                      <p className="qz-review-question">
                        {i + 1}. {a.question}
                      </p>
                      <p className="qz-review-wrong">Reponse donnee : {a.selectedText || "(pas de reponse)"}</p>
                      <p className="qz-review-correct">Bonne reponse : {a.correctText}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          <Link href={backHref} className="qz-btn-primary">
            Retour au quiz
          </Link>
        </div>
      </div>
    );
  }

  // Simulator: the current question's branch and its position within it.
  const branchIndex = simulation && current ? branches.findIndex((b) => b.key === current.branchKey) : -1;
  const branch = branchIndex >= 0 ? branches[branchIndex] : undefined;
  const firstOfBranch = branch ? questions.findIndex((x) => x.branchKey === branch.key) : 0;

  // Announces the next branch only: the grades are kept for the final screen.
  if (simulation && intermission && branch) {
    return (
      <div className="qz-quiz-screen px-6 py-10">
        <div className="qz-result-card">
          {secondsLeft !== null && (
            <span className={`qz-score-pill qz-timer-pill ${secondsLeft <= 600 ? "is-urgent" : ""}`} title="Temps restant">
              ⏱ {formatDuration(secondsLeft)}
            </span>
          )}
          <span className="qz-sim-step">
            {singleBranch ? "Test individuel" : `Prochain examen (${branchIndex + 1} / ${branches.length})`}
          </span>
          <h1 className="qz-result-title">{branch.label}</h1>
          <p className="qz-result-message">
            {branch.count} questions · {branch.matieres.join(" · ")}
          </p>
          <button type="button" className="qz-btn-primary" onClick={() => setIntermission(false)}>
            Commencer l&apos;examen
          </button>
        </div>
      </div>
    );
  }

  if (exam && finished) {
    const total = questions.length;
    const grade = swissGrade(score, total);
    const roundedGrade = Math.round(grade * 10) / 10;
    const passed = grade >= 4;
    const unanswered = total - answers.length;
    const wrongAnswers = answers.filter((a) => !a.isCorrect);
    const gradeColor = grade >= 5 ? "var(--qz-success)" : passed ? "var(--qz-warning)" : "var(--qz-error)";
    const branchTally = new Map<string, { label: string; count: number; correct: number }>();
    const tally = (title: string | undefined) => {
      const b = title ? branchOfTitle(title) : undefined;
      if (!b) return undefined;
      const t = branchTally.get(b.key) ?? { label: b.label, count: 0, correct: 0 };
      branchTally.set(b.key, t);
      return t;
    };
    for (const q of questions) {
      const t = tally(q.themeTitle);
      if (t) t.count += 1;
    }
    for (const a of answers) {
      const t = a.isCorrect ? tally(a.themeTitle) : undefined;
      if (t) t.correct += 1;
    }
    const radarItems: RadarItem[] = SIMULATION_DISPLAY_ORDER.flatMap((key) => {
      const t = branchTally.get(key);
      return t && t.count > 0 ? [{ key, label: t.label, count: t.count, correct: t.correct, grade: branchGrade(t.correct, t.count) }] : [];
    });

    return (
      <div className="qz-quiz-screen px-6 py-10">
        <div className="qz-result-card">
          <div className="qz-result-emoji">{passed ? "🎓" : "📝"}</div>
          <h1 className="qz-result-title">{timedOut ? "Temps ecoule !" : "Test termine !"}</h1>

          <div className="qz-score-display" style={{ color: gradeColor }}>
            <span className="qz-score-fraction">Note : {grade.toFixed(2)}</span>
            <span className="qz-score-percent">
              Arrondie au dixieme : {roundedGrade.toFixed(1)} · {passed ? "Reussi" : "Echoue"}
            </span>
          </div>

          <p className="qz-result-message">
            {score} bonne(s) reponse(s) sur {total} questions : note = {score} / {total} x 5 + 1
          </p>

          <div className="qz-result-progress">
            <div className="qz-result-progress-fill" style={{ width: `${((grade - 1) / 5) * 100}%`, background: gradeColor }} />
          </div>

          <div className="qz-result-stats">
            <div className="qz-stat qz-stat-correct">
              <span className="qz-stat-value">{score}</span>
              <span className="qz-stat-label">Bonnes reponses</span>
            </div>
            <div className="qz-stat qz-stat-wrong">
              <span className="qz-stat-value">{wrongAnswers.length}</span>
              <span className="qz-stat-label">Mauvaises reponses</span>
            </div>
            {unanswered > 0 && (
              <div className="qz-stat">
                <span className="qz-stat-value">{unanswered}</span>
                <span className="qz-stat-label">Sans reponse</span>
              </div>
            )}
          </div>

          <div className="qz-result-stats">
            <div className="qz-stat">
              <span className="qz-stat-value">{formatDuration(elapsedSeconds)}</span>
              <span className="qz-stat-label">Temps utilise (max 3:00:00)</span>
            </div>
            <div className="qz-stat">
              <span className="qz-stat-value">{averageSeconds === null ? "-" : formatDuration(averageSeconds)}</span>
              <span className="qz-stat-label">Temps moyen par question</span>
            </div>
          </div>

          <BranchRadar items={radarItems} passGrade={4} />

          <ThemeTimes answers={answers} />

          {wrongAnswers.length > 0 && (
            <div style={{ width: "100%", display: "flex", flexDirection: "column", gap: "1rem" }}>
              <button type="button" className="qz-btn-secondary" onClick={() => setShowReview((v) => !v)}>
                {showReview ? "Masquer" : "Revoir"} les {wrongAnswers.length} mauvaises reponses
              </button>
              {showReview && (
                <div className="qz-review-list">
                  {wrongAnswers.map((a, i) => (
                    <div key={i} className="qz-review-item">
                      <p className="qz-review-question">
                        {i + 1}. {a.question}
                      </p>
                      <p className="qz-review-wrong">Reponse donnee : {a.selectedText || "(pas de reponse)"}</p>
                      <p className="qz-review-correct">Bonne reponse : {a.correctText}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          <Link href={backHref} className="qz-btn-primary">
            Retour au quiz
          </Link>
        </div>
      </div>
    );
  }

  if (index >= questions.length) {
    const total = questions.length;
    const percentage = Math.round((score / total) * 100);
    const wrongAnswers = answers.filter((a) => !a.isCorrect);
    const resultMessage =
      percentage >= 90
        ? { emoji: "🏆", text: "Excellent ! Maitrise parfaite." }
        : percentage >= 75
          ? { emoji: "🎯", text: "Tres bien ! Quelques points a revoir." }
          : percentage >= 60
            ? { emoji: "📖", text: "Bien ! Continuez a vous entrainer." }
            : percentage >= 40
              ? { emoji: "💪", text: "En progres. Revisez les mauvaises reponses." }
              : { emoji: "📝", text: "A retravailler. Ne vous decouragez pas !" };
    const scoreColor = percentage >= 75 ? "var(--qz-success)" : percentage >= 50 ? "var(--qz-warning)" : "var(--qz-error)";

    return (
      <div className="qz-quiz-screen px-6 py-10">
        <div className="qz-result-card">
          <div className="qz-result-emoji">{resultMessage.emoji}</div>
          <h1 className="qz-result-title">{mode === "ENTRAINEMENT" ? "Entrainement termine !" : "Test termine !"}</h1>

          <div className="qz-score-display" style={{ color: scoreColor }}>
            <span className="qz-score-fraction">
              {score} / {total}
            </span>
            <span className="qz-score-percent">{percentage}%</span>
          </div>

          <p className="qz-result-message">{resultMessage.text}</p>

          {earnedBadges.length > 0 && (
            <p style={{ color: "var(--qz-success)", fontWeight: 600 }}>
              Nouveau(x) badge(s) debloque(s) : {earnedBadges.join(", ")}
            </p>
          )}

          <div className="qz-result-progress">
            <div className="qz-result-progress-fill" style={{ width: `${percentage}%`, background: scoreColor }} />
          </div>

          <div className="qz-result-stats">
            <div className="qz-stat qz-stat-correct">
              <span className="qz-stat-value">{score}</span>
              <span className="qz-stat-label">Bonnes reponses</span>
            </div>
            <div className="qz-stat qz-stat-wrong">
              <span className="qz-stat-value">{total - score}</span>
              <span className="qz-stat-label">Mauvaises reponses</span>
            </div>
          </div>

          {wrongAnswers.length > 0 && (
            <div style={{ width: "100%", display: "flex", flexDirection: "column", gap: "1rem" }}>
              <button type="button" className="qz-btn-secondary" onClick={() => setShowReview((v) => !v)}>
                {showReview ? "Masquer" : "Revoir"} les {wrongAnswers.length} mauvaises reponses
              </button>
              {showReview && (
                <div className="qz-review-list">
                  {wrongAnswers.map((a, i) => (
                    <div key={i} className="qz-review-item">
                      <p className="qz-review-question">
                        {i + 1}. {a.question}
                      </p>
                      <p className="qz-review-wrong">Reponse donnee : {a.selectedText || "(pas de reponse)"}</p>
                      <p className="qz-review-correct">Bonne reponse : {a.correctText}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          <Link href={backHref} className="qz-btn-primary">
            Retour au quiz
          </Link>
        </div>
      </div>
    );
  }

  const q = current!;
  const progressPct = ((result ? index + 1 : index) / questions.length) * 100;

  return (
    <div className="qz-quiz-screen px-6 py-10">
      <div className="qz-quiz-header">
        <div className="qz-progress-info">
          <span className="qz-question-counter">
            {branch ? (
              <>
                {!singleBranch && <>Examen {branchIndex + 1} / {branches.length} · </>}
                {branch.label} · Question {index - firstOfBranch + 1} /{" "}
                {branch.count}
              </>
            ) : (
              <>
                Question {index + 1} / {questions.length}
              </>
            )}
          </span>
          <div className="qz-header-right">
            {secondsLeft !== null && (
              <span
                className={`qz-score-pill qz-timer-pill ${secondsLeft <= (exam ? 600 : 60) ? "is-urgent" : ""}`}
                title="Temps restant"
              >
                ⏱ {formatDuration(secondsLeft)}
              </span>
            )}
            {exam ? (
              <span className="qz-score-pill" title="Temps moyen par question repondue">
                Moy. {averageSeconds === null ? "-" : formatDuration(averageSeconds)} / question
              </span>
            ) : (
              <span className="qz-score-pill">Score : {score}</span>
            )}
            {exam && (
              <button type="button" className="qz-btn-quit" onClick={() => {
                  setEndedAt(Date.now());
                  setEndedEarly(true);
                }} disabled={submitting}>
                {simulation && !singleBranch ? "Terminer la simulation" : "Terminer le test"}
              </button>
            )}
            <Link href={backHref} className="qz-btn-quit">
              Quitter
            </Link>
          </div>
        </div>
        <div className="qz-progress-bar">
          <div className="qz-progress-fill" style={{ width: `${progressPct}%` }} />
        </div>
      </div>

      <div className="qz-question-card">
        {exam && q.themeTitle && <p className="qz-question-theme">{q.themeTitle}</p>}
        <p className="qz-question-text">{q.enonce}</p>
        {quizId && q.themeId && (
          <Link
            href={`/quizzes/${quizId}/edit/${q.themeId}/${q.id}`}
            target="_blank"
            rel="noopener noreferrer"
            className="qz-question-edit-link"
            title="Modifier cette question"
          >
            ✏️
          </Link>
        )}
      </div>

      {!result && (
        <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
          {mode === "REPONSE_LIBRE" ? (
            <>
              <textarea
                value={freeText}
                onChange={(e) => setFreeText(e.target.value)}
                rows={5}
                className="qz-calc-input"
                placeholder="Redigez votre reponse..."
              />
              <button type="button" className="qz-btn-primary qz-btn-valider" onClick={submitFreeText} disabled={submitting}>
                {submitting ? "Envoi..." : "Valider"}
              </button>
            </>
          ) : q.type === "QCM_SIMPLE" ? (
            <div className="qz-choices">
              {shuffledChoices.map(({ text, label }) => (
                <button
                  key={text}
                  type="button"
                  className={`qz-choice ${selectedSingle === text ? "is-selected" : ""}`}
                  onClick={() => selectSingle(text)}
                  disabled={submitting}
                >
                  <span className="qz-choice-id">{label}</span>
                  <span className="qz-choice-text">{text}</span>
                </button>
              ))}
            </div>
          ) : q.type === "QCM_MULTIPLE" ? (
            <div className="qz-choices">
              {shuffledChoices.map(({ text, label }) => (
                <button
                  key={text}
                  type="button"
                  className={`qz-choice ${selectedMultiple.includes(text) ? "is-selected" : ""}`}
                  onClick={() => toggleMultiple(text)}
                >
                  <span aria-hidden="true" style={{ fontSize: "1.25rem", lineHeight: 1, flexShrink: 0 }}>
                    {selectedMultiple.includes(text) ? "☑" : "☐"}
                  </span>
                  <span className="qz-choice-id">{label}</span>
                  <span className="qz-choice-text">{text}</span>
                </button>
              ))}
              <button
                type="button"
                className="qz-btn-primary qz-btn-valider"
                disabled={selectedMultiple.length === 0 || submitting}
                onClick={submitMultiple}
              >
                Valider ({selectedMultiple.length} selectionnee{selectedMultiple.length > 1 ? "s" : ""})
              </button>
            </div>
          ) : q.type === "ORDRE" ? (
            <div className="qz-choices">
              <p className="qz-order-hint">
                Remettez les elements dans le bon ordre : glissez-les ou utilisez les fleches.
              </p>
              {orderItems.map((text, i) => (
                <div
                  key={text}
                  className={`qz-choice qz-order-item ${dragIndex === i ? "is-selected" : ""}`}
                  draggable={!submitting}
                  onDragStart={(e) => {
                    setDragIndex(i);
                    e.dataTransfer.effectAllowed = "move";
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    if (dragIndex !== null && dragIndex !== i) {
                      moveOrderItem(dragIndex, i);
                      setDragIndex(i);
                    }
                  }}
                  onDragEnd={() => setDragIndex(null)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragIndex(null);
                  }}
                >
                  <span className="qz-order-handle" aria-hidden="true">
                    ⠿
                  </span>
                  <span className="qz-choice-id">{i + 1}</span>
                  <span className="qz-choice-text">{text}</span>
                  <span className="qz-order-arrows">
                    <button
                      type="button"
                      className="qz-order-arrow"
                      onClick={() => moveOrderItem(i, i - 1)}
                      disabled={i === 0 || submitting}
                      aria-label={`Monter « ${text} »`}
                    >
                      ▲
                    </button>
                    <button
                      type="button"
                      className="qz-order-arrow"
                      onClick={() => moveOrderItem(i, i + 1)}
                      disabled={i === orderItems.length - 1 || submitting}
                      aria-label={`Descendre « ${text} »`}
                    >
                      ▼
                    </button>
                  </span>
                </div>
              ))}
              <button type="button" className="qz-btn-primary qz-btn-valider" disabled={submitting} onClick={submitOrder}>
                {submitting ? "Envoi..." : "Valider l'ordre"}
              </button>
            </div>
          ) : q.type === "DATE" ? (
            <>
              <input type="date" value={dateValue} onChange={(e) => setDateValue(e.target.value)} className="qz-calc-input" />
              <button type="button" className="qz-btn-primary qz-btn-valider" disabled={!dateValue || submitting} onClick={submitDate}>
                Valider
              </button>
            </>
          ) : (
            <div className="qz-calc-block">
              <div className="qz-calc-input-row">
                <input
                  type="number"
                  step="any"
                  value={numberValue}
                  onChange={(e) => setNumberValue(e.target.value)}
                  placeholder="Votre reponse"
                  className="qz-calc-input"
                  disabled={submitting}
                />
                <span className="qz-calc-unit">{q.uniteReponse}</span>
              </div>
              <button
                type="button"
                className="qz-btn-primary qz-btn-valider"
                disabled={numberValue.trim() === "" || submitting}
                onClick={submitCalc}
              >
                Valider
              </button>
              <Calculator />
            </div>
          )}
        </div>
      )}

      {allowComment && <div className="qz-question-comment">
        <label className="qz-question-comment-label" htmlFor="qz-question-comment">
          Un commentaire sur cette question ? (optionnel)
        </label>
        <textarea
          id="qz-question-comment"
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          rows={2}
          className="qz-calc-input"
          placeholder="Ecrivez votre message ici..."
          disabled={!!result}
        />
      </div>}

      {result && (
        <>
          {q.type === "QCM_SIMPLE" && (
            <div className="qz-choices">
              {shuffledChoices.map(({ text, label }) => {
                const isCorrectChoice = (result.correctChoices ?? []).includes(text);
                const wasSelected = selectedSingle === text;
                const cls = isCorrectChoice && wasSelected
                  ? "is-correct"
                  : isCorrectChoice
                    ? "is-missed"
                    : wasSelected
                      ? "is-wrong"
                      : "is-faded";
                return (
                  <div key={text} className={`qz-choice ${cls}`}>
                    <span className="qz-choice-id">{label}</span>
                    <span className="qz-choice-text">{text}</span>
                  </div>
                );
              })}
            </div>
          )}

          {q.type === "QCM_MULTIPLE" && (
            <div className="qz-choices">
              {shuffledChoices.map(({ text, label }) => {
                const isCorrectChoice = (result.correctChoices ?? []).includes(text);
                const wasSelected = selectedMultiple.includes(text);
                const cls = isCorrectChoice && wasSelected
                  ? "is-correct"
                  : isCorrectChoice
                    ? "is-missed"
                    : wasSelected
                      ? "is-wrong"
                      : "is-faded";
                const marker = isCorrectChoice && wasSelected ? "✓" : isCorrectChoice ? "!" : wasSelected ? "✗" : label;
                return (
                  <div key={text} className={`qz-choice ${cls}`}>
                    <span className="qz-choice-id">{marker}</span>
                    <span className="qz-choice-text">{text}</span>
                  </div>
                );
              })}
            </div>
          )}

          {q.type === "ORDRE" && mode !== "REPONSE_LIBRE" && (
            <div className="qz-choices">
              {orderItems.map((text, i) => {
                const expected = result.correctChoices ?? [];
                const ok = expected[i] === text;
                const correctPos = expected.indexOf(text);
                return (
                  <div key={text} className={`qz-choice ${ok ? "is-correct" : "is-wrong"}`}>
                    <span className="qz-choice-id">{ok ? "✓" : "✗"}</span>
                    <span className="qz-choice-text">
                      {i + 1}. {text}
                      {!ok && correctPos !== -1 && <em className="qz-order-correct-pos"> (position correcte : {correctPos + 1})</em>}
                    </span>
                  </div>
                );
              })}
            </div>
          )}

          <div className={`qz-feedback ${result.isCorrect ? "qz-feedback-correct" : "qz-feedback-wrong"}`}>
            {result.isCorrect
              ? "Bonne reponse !"
              : q.type === "ORDRE" && result.correctChoices
                ? "Mauvais ordre -- L'ordre correct :"
                : `Mauvaise reponse${result.correctAnswerText ? ` -- La bonne reponse : ${result.correctAnswerText}` : ""}`}
            {!result.isCorrect && q.type === "ORDRE" && result.correctChoices && (
              <ol className="qz-order-solution">
                {result.correctChoices.map((el) => (
                  <li key={el}>{el}</li>
                ))}
              </ol>
            )}
          </div>

          {result.feedback && (
            <div className="qz-calc-explanation">{result.feedback}</div>
          )}

          <div className="qz-quiz-footer">
            <button type="button" onClick={next} className="qz-btn-primary qz-btn-next">
              {index + 1 >= questions.length ? "Voir les resultats" : "Question suivante"}
            </button>
          </div>
        </>
      )}
    </div>
  );
}
