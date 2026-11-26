import { Temporal } from "@js-temporal/polyfill";
import { describe, expect, it } from "vitest";
import {
  classifyAppointment,
  transitionRecallReview,
  type ReviewPhase,
  type ReviewState,
} from "./review-scheduler.transitions.ts";

const timeZone = "Asia/Tehran";

function local(value: string): Temporal.Instant {
  return Temporal.ZonedDateTime.from(`${value}[${timeZone}]`).toInstant();
}

function state(
  phase: ReviewPhase,
  nextAppointment: string | null,
  intervalDays: number | null,
  qualifyingResults: readonly boolean[] = [],
): ReviewState {
  const retry = phase === "RETRY";
  return {
    phase,
    nextReviewDate: nextAppointment && !retry ? Temporal.PlainDate.from(nextAppointment.slice(0, 10)) : null,
    nextRetryAt: nextAppointment && retry ? local(nextAppointment) : null,
    intervalDays,
    qualifyingResults,
  };
}

describe("transitionRecallReview", () => {
  it.each([
    { label: "NEW with an appointment", value: state("NEW", "2026-10-12T00:00", null) },
    { label: "NEW with an interval", value: state("NEW", null, 30) },
    { label: "STEP_1 with a mismatched interval", value: state("STEP_1", "2026-10-12T00:00", 3) },
    { label: "STEP_3 without an appointment", value: state("STEP_3", null, 3) },
    { label: "ADAPTIVE with an invalid interval", value: state("ADAPTIVE", "2026-10-12T00:00", 181) },
    { label: "RETRY without an appointment", value: state("RETRY", null, 7) },
  ])("rejects contradictory state: $label", ({ value }) => {
    expect(() => transitionRecallReview(value, { correct: true }, local("2026-10-12T10:00"), timeZone)).toThrow();
  });

  it("rejects a runtime result whose correct value is not boolean", () => {
    expect(() => transitionRecallReview(
      state("NEW", null, null),
      { correct: "yes" } as unknown as { correct: boolean },
      local("2026-10-12T10:00"),
      timeZone,
    )).toThrow("boolean correct value");
  });

  it("rejects a NEW phase paired with an appointment in the timing helper", () => {
    expect(() => classifyAppointment(
      "NEW",
      Temporal.PlainDate.from("2026-10-12"),
      null,
      local("2026-10-12T10:00"),
      timeZone,
    )).toThrow("NEW review state requires null dates");
  });

  it("rejects unsupported confidence even when it is an inherited object key", () => {
    expect(() => transitionRecallReview(
      state("STEP_7", "2026-10-12T00:00", 7),
      { correct: true, confidence: "toString" as never },
      local("2026-10-12T10:00"),
      timeZone,
    )).toThrow("Confidence must be LOW, MEDIUM, or HIGH");
  });

  it("progresses NEW through all introductory steps and graduates from a seven-day base", () => {
    const first = transitionRecallReview(state("NEW", null, null), { correct: true }, local("2026-10-12T10:00"), timeZone);
    expect(first).toMatchObject({ phase: "STEP_1", intervalDays: 1, qualifiesForPerformance: false });
    expect(first.nextReviewDate?.toString()).toBe("2026-10-13");

    const oneDay = transitionRecallReview(
      { ...first, qualifyingResults: first.qualifyingResults },
      { correct: true }, local("2026-10-13T12:00"), timeZone,
    );
    expect(oneDay).toMatchObject({ phase: "STEP_3", intervalDays: 3, qualifiesForPerformance: true, qualifyingResults: [true] });

    const threeDays = transitionRecallReview(oneDay, { correct: true }, local("2026-10-16T09:00"), timeZone);
    expect(threeDays).toMatchObject({ phase: "STEP_7", intervalDays: 7, qualifiesForPerformance: true, qualifyingResults: [true, true] });

    const sevenDays = transitionRecallReview(threeDays, { correct: true }, local("2026-10-23T09:00"), timeZone);
    expect(sevenDays).toMatchObject({ phase: "ADAPTIVE", intervalDays: 18, qualifiesForPerformance: true, qualifyingResults: [true, true, true] });
  });

  it("graduates from the seven-day base using the qualifying results plus the current success", () => {
    const result = transitionRecallReview(
      state("STEP_7", "2026-10-12T00:00", 7, [false, true, true]),
      { correct: true },
      local("2026-10-12T09:00"),
      timeZone,
    );

    expect(result).toMatchObject({ phase: "ADAPTIVE", intervalDays: 17, qualifiesForPerformance: true });
    expect(result.qualifyingResults).toEqual([false, true, true, true]);
  });

  it.each([
    { phase: "NEW" as const, appointment: null, interval: null, qualifies: false },
    { phase: "STEP_1" as const, appointment: "2026-10-12T00:00", interval: 1, qualifies: true },
    { phase: "STEP_3" as const, appointment: "2026-10-12T00:00", interval: 3, qualifies: true },
    { phase: "STEP_7" as const, appointment: "2026-10-12T00:00", interval: 7, qualifies: true },
    { phase: "ADAPTIVE" as const, appointment: "2026-10-12T00:00", interval: 10, qualifies: true },
  ])("sends a failed $phase answer to RETRY", ({ phase, appointment, interval, qualifies }) => {
    const result = transitionRecallReview(
      state(phase, appointment, interval, [true]),
      { correct: false },
      local("2026-10-12T10:00"),
      timeZone,
    );

    expect(result).toMatchObject({ phase: "RETRY", intervalDays: interval, qualifiesForPerformance: qualifies });
    expect(result.qualifyingResults).toEqual(qualifies ? [true, false] : [true]);
    expect(result.nextRetryAt?.equals(local("2026-10-12T10:10"))).toBe(true);
  });

  it("keeps an overdue retry in RETRY and schedules another exact ten-minute retry", () => {
    const result = transitionRecallReview(
      state("RETRY", "2026-10-12T10:10", 7, [true, false]),
      { correct: false },
      local("2026-10-20T08:00"),
      timeZone,
    );

    // RETRY's intervalDays is the preserved day-scale interval to resume, not the ten-minute delay.
    expect(result).toMatchObject({ phase: "RETRY", intervalDays: 7, qualifiesForPerformance: false });
    expect(result.qualifyingResults).toEqual([true, false]);
    expect(result.nextRetryAt?.equals(local("2026-10-20T08:10"))).toBe(true);
    expect(result.appointmentTiming).toBe("OVERDUE");
  });

  it("preserves a future day-scale appointment after an early success", () => {
    const appointment = Temporal.PlainDate.from("2026-10-15");
    const result = transitionRecallReview(
      { phase: "ADAPTIVE", nextReviewDate: appointment, nextRetryAt: null, intervalDays: 17, qualifyingResults: [true, false] },
      { correct: true },
      local("2026-10-14T23:00"),
      timeZone,
    );

    expect(result).toMatchObject({ phase: "ADAPTIVE", intervalDays: 17, qualifiesForPerformance: false, qualifyingResults: [true, false], appointmentTiming: "FUTURE" });
    expect(result.nextReviewDate?.equals(appointment)).toBe(true);
  });

  it("starts relearning after an early failure without adding it to performance history", () => {
    const result = transitionRecallReview(
      state("ADAPTIVE", "2026-10-15T00:00", 17, [true, false]),
      { correct: false },
      local("2026-10-14T23:00"),
      timeZone,
    );

    expect(result).toMatchObject({ phase: "RETRY", intervalDays: 17, qualifiesForPerformance: false, qualifyingResults: [true, false], appointmentTiming: "FUTURE" });
    expect(result.nextRetryAt?.equals(local("2026-10-14T23:10"))).toBe(true);
  });

  it("records only the recovered result for a missed day-scale appointment", () => {
    const initial = state("STEP_3", "2026-10-12T00:00", 3, [true]);
    expect(classifyAppointment(initial.phase, initial.nextReviewDate, initial.nextRetryAt, local("2026-10-16T09:00"), timeZone)).toBe("OVERDUE");

    const result = transitionRecallReview(initial, { correct: true }, local("2026-10-16T09:00"), timeZone);
    expect(result.qualifyingResults).toEqual([true, true]);
    expect(result).toMatchObject({ phase: "STEP_7", qualifiesForPerformance: true, appointmentTiming: "OVERDUE" });
  });

  it("classifies the local midnight boundary as early immediately before and due at midnight", () => {
    const due = state("STEP_1", "2026-10-13T00:00", 1);
    const beforeMidnight = local("2026-10-12T23:59");
    const atMidnight = local("2026-10-13T00:00");

    expect(classifyAppointment(due.phase, due.nextReviewDate, due.nextRetryAt, beforeMidnight, timeZone)).toBe("FUTURE");
    expect(classifyAppointment(due.phase, due.nextReviewDate, due.nextRetryAt, atMidnight, timeZone)).toBe("TODAY");
    expect(transitionRecallReview(due, { correct: true }, beforeMidnight, timeZone).phase).toBe("STEP_1");
    expect(transitionRecallReview(due, { correct: true }, atMidnight, timeZone).phase).toBe("STEP_3");
  });

  it("keeps a day-scale appointment as the same calendar date when interpreted in a changed timezone", () => {
    const dueDate = Temporal.PlainDate.from("2026-10-13");
    const sameInstant = Temporal.Instant.from("2026-10-13T02:00:00Z");

    expect(classifyAppointment("STEP_1", dueDate, null, sameInstant, "Asia/Tehran")).toBe("TODAY");
    expect(classifyAppointment("STEP_1", dueDate, null, sameInstant, "America/Los_Angeles")).toBe("FUTURE");
    expect(dueDate.toString()).toBe("2026-10-13");
  });

  it("keeps a retry unavailable until its exact time, including across local midnight", () => {
    // The prior failure was at 23:55, so its ten-minute appointment is 00:05.
    const retry = state("RETRY", "2026-10-13T00:05", 3, [true]);
    const before = local("2026-10-13T00:04");
    const due = local("2026-10-13T00:05");

    expect(classifyAppointment(retry.phase, retry.nextReviewDate, retry.nextRetryAt, before, timeZone)).toBe("FUTURE");
    expect(transitionRecallReview(retry, { correct: true }, before, timeZone).phase).toBe("RETRY");
    expect(classifyAppointment(retry.phase, retry.nextReviewDate, retry.nextRetryAt, due, timeZone)).toBe("TODAY");
    const completedRetry = transitionRecallReview(retry, { correct: true }, due, timeZone);
    expect(completedRetry).toMatchObject({ phase: "STEP_1", intervalDays: 1, qualifiesForPerformance: false });
    expect(completedRetry.nextReviewDate?.toString()).toBe("2026-10-14");
  });
});
