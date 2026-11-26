// Managed quizzes are immutable snapshots so edits cannot change an existing attempt's answers.
export function isSimpleLessonQuiz(data: unknown): boolean {
  return Boolean(data && typeof data === "object" && "simpleLessonQuiz" in data && data.simpleLessonQuiz === true);
}

export function isSupersededLessonQuiz(data: unknown): boolean {
  return isSimpleLessonQuiz(data) && "superseded" in (data as object) && (data as { superseded?: boolean }).superseded === true;
}
