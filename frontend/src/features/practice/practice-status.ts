export function practiceStatusForWord<T>(
  statuses: Record<string, T>,
  wordId: string | null,
  empty: T,
): T {
  return wordId ? statuses[wordId] ?? empty : empty;
}
