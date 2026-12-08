// "Test à blanc": a tiny 3-question exam to try the exam flow (timer, Swiss
// grade, best grade) in a few minutes. Its questions live in one theme linked
// to no quiz (so it never shows up as a chapter, in LE TEST or in the
// simulator), found by its description `examen-blanc:<quizId>`.

export const BLANK_MARKER = "examen-blanc";
export const blankMarker = (quizId: string) => `${BLANK_MARKER}:${quizId}`;
export const BLANK_DURATION_MS = 5 * 60 * 1000;
