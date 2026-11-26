import { Temporal } from "@js-temporal/polyfill";
import {
  calculateNextInterval,
  REVIEW_SCHEDULER_MATH_POLICY,
  type RecallConfidence,
} from "./review-scheduler.math.ts";

export type ReviewPhase = "NEW" | "STEP_1" | "STEP_3" | "STEP_7" | "ADAPTIVE" | "RETRY";
export type AppointmentTiming = "UNSCHEDULED" | "FUTURE" | "TODAY" | "OVERDUE";

/** Experimental timing policy. Failure/reset behavior is defined in transitionRecallReview. */
export const REVIEW_SCHEDULER_TRANSITION_POLICY = {
  retryDelayMinutes: 10,
  introductoryIntervals: {
    STEP_1: 1,
    STEP_3: 3,
    STEP_7: 7,
  },
} as const;

export type ReviewState = {
  phase: ReviewPhase;
  /** Calendar due date for day-scale phases; null for NEW and RETRY. */
  nextReviewDate: Temporal.PlainDate | null;
  /** Exact due instant for RETRY; null for day-scale phases and NEW. */
  nextRetryAt: Temporal.Instant | null;
  /** Day-scale interval; during RETRY this retains the interval to resume (null for a NEW-word retry). */
  intervalDays: number | null;
  /** Prior qualifying outcomes only, oldest to newest. */
  qualifyingResults: readonly boolean[];
};

export type RecallReviewResult = {
  correct: boolean;
  confidence?: RecallConfidence;
};

export type ReviewTransition = {

  phase: ReviewPhase;
  nextReviewDate: Temporal.PlainDate | null;
  nextRetryAt: Temporal.Instant | null;
  intervalDays: number | null;
  qualifiesForPerformance: boolean;
  qualifyingResults: boolean[];
  /** Timing classification of the appointment answered, not a learning phase. */
  appointmentTiming: AppointmentTiming;
};

const DAY_SCALE_PHASES = new Set<ReviewPhase>(["STEP_1", "STEP_3", "STEP_7", "ADAPTIVE"]);
const REVIEW_PHASES = new Set<ReviewPhase>(["NEW", "STEP_1", "STEP_3", "STEP_7", "ADAPTIVE", "RETRY"]);

function assertReviewState(state: ReviewState): void {
  if (!state || typeof state !== "object" || !REVIEW_PHASES.has(state.phase)) {
    throw new TypeError("Review state must have a supported phase.");
  }

  if (!Array.isArray(state.qualifyingResults) || !state.qualifyingResults.every((outcome) => typeof outcome === "boolean")) {
    throw new TypeError("Qualifying results must be an array of boolean outcomes ordered oldest to newest.");
  }

  if (state.nextReviewDate !== null && !(state.nextReviewDate instanceof Temporal.PlainDate)) {
    throw new TypeError("Review due date must be a Temporal.PlainDate or null.");
  }
  if (state.nextRetryAt !== null && !(state.nextRetryAt instanceof Temporal.Instant)) {
    throw new TypeError("Retry due time must be a Temporal.Instant or null.");
  }

  const policy = REVIEW_SCHEDULER_MATH_POLICY;
  const isValidInterval = (value: number | null) =>
    Number.isInteger(value) && value! >= policy.minimumIntervalDays && value! <= policy.maximumIntervalDays;

  switch (state.phase) {
    case "NEW":
      if (state.nextReviewDate !== null || state.nextRetryAt !== null || state.intervalDays !== null) {
        throw new RangeError("NEW review state requires null dates and a null interval.");
      }
      break;
    case "STEP_1":
    case "STEP_3":
    case "STEP_7":
      if (!(state.nextReviewDate instanceof Temporal.PlainDate) || state.nextRetryAt !== null || state.intervalDays !== REVIEW_SCHEDULER_TRANSITION_POLICY.introductoryIntervals[state.phase]) {
        throw new RangeError(`${state.phase} review state requires a due date and its configured interval, with no retry time.`);
      }
      break;
    case "ADAPTIVE":
      if (!(state.nextReviewDate instanceof Temporal.PlainDate) || state.nextRetryAt !== null || !isValidInterval(state.intervalDays)) {
        throw new RangeError(`ADAPTIVE review state requires a due date and an interval between ${policy.minimumIntervalDays} and ${policy.maximumIntervalDays} days, with no retry time.`);
      }
      break;
    case "RETRY":
      if (!(state.nextRetryAt instanceof Temporal.Instant) || state.nextReviewDate !== null || (state.intervalDays !== null && !isValidInterval(state.intervalDays))) {
        throw new RangeError(`RETRY review state requires an exact retry time and a preserved interval between ${policy.minimumIntervalDays} and ${policy.maximumIntervalDays} days, or null for a new word.`);
      }
      break;
  }
}

function assertRecallResult(result: RecallReviewResult): void {
  if (!result || typeof result !== "object" || typeof result.correct !== "boolean") {
    throw new TypeError("Recall result must include a boolean correct value.");
  }
  if (result.confidence !== undefined && !["LOW", "MEDIUM", "HIGH"].includes(result.confidence)) {
    throw new RangeError("Confidence must be LOW, MEDIUM, or HIGH.");
  }
}

function addLocalDays(
  instant: Temporal.Instant,
  days: number,
  timeZone: string,
): Temporal.PlainDate {
  return instant.toZonedDateTimeISO(timeZone).toPlainDate().add({ days });
}

export function classifyAppointment(
  phase: ReviewPhase,
  nextReviewDate: Temporal.PlainDate | null,
  nextRetryAt: Temporal.Instant | null,
  at: Temporal.Instant,
  timeZone: string,
): AppointmentTiming {
  if (!REVIEW_PHASES.has(phase)) throw new TypeError("Review state must have a supported phase.");
  if (!(at instanceof Temporal.Instant)) throw new TypeError("Review time must be a Temporal.Instant.");
  if (nextReviewDate !== null && !(nextReviewDate instanceof Temporal.PlainDate)) {
    throw new TypeError("Review due date must be a Temporal.PlainDate or null.");
  }
  if (nextRetryAt !== null && !(nextRetryAt instanceof Temporal.Instant)) {
    throw new TypeError("Retry due time must be a Temporal.Instant or null.");
  }
  if (phase === "NEW" && nextReviewDate === null && nextRetryAt === null) return "UNSCHEDULED";
  if (phase === "NEW") throw new RangeError("NEW review state requires null dates.");

  if (phase === "RETRY") {
    if (!nextRetryAt || nextReviewDate !== null) throw new RangeError("RETRY review state requires only an exact retry time.");
    if (Temporal.Instant.compare(at, nextRetryAt) < 0) return "FUTURE";
    const today = at.toZonedDateTimeISO(timeZone).toPlainDate();
    const retryDate = nextRetryAt.toZonedDateTimeISO(timeZone).toPlainDate();
    return Temporal.PlainDate.compare(today, retryDate) > 0 ? "OVERDUE" : "TODAY";
  }

  if (!nextReviewDate || nextRetryAt !== null) {
    throw new RangeError(`${phase} review state requires only a calendar due date.`);
  }
  const today = at.toZonedDateTimeISO(timeZone).toPlainDate();
  const comparison = Temporal.PlainDate.compare(today, nextReviewDate);
  if (comparison < 0) return "FUTURE";
  if (comparison > 0) return "OVERDUE";
  return "TODAY";
}

/**
 * Apply one recall answer to a review state. `qualifyingResults` in the input
 * contains only prior qualifying day-scale results; this function appends the
 * current result when its previous appointment makes it eligible.
 */
export function transitionRecallReview(
  
  state: ReviewState,
  result: RecallReviewResult,
  reviewedAt: Temporal.Instant,
  timeZone: string,
): ReviewTransition {
  assertReviewState(state);
  assertRecallResult(result);
  if (!(reviewedAt instanceof Temporal.Instant)) throw new TypeError("Review time must be a Temporal.Instant.");
  // Force timezone validation at the boundary, including paths that do not add a day.
  reviewedAt.toZonedDateTimeISO(timeZone);
  const priorQualifyingResults = state.qualifyingResults.slice(-REVIEW_SCHEDULER_MATH_POLICY.recentResultLimit);

  const appointmentTiming = classifyAppointment(
    state.phase,
    state.nextReviewDate,
    state.nextRetryAt,
    reviewedAt,
    timeZone,
  );
  const isEarly = appointmentTiming === "FUTURE";
  const qualifiesForPerformance = DAY_SCALE_PHASES.has(state.phase) && !isEarly;
  const qualifyingResults = qualifiesForPerformance
    ? [...priorQualifyingResults, result.correct].slice(-REVIEW_SCHEDULER_MATH_POLICY.recentResultLimit)
    : [...priorQualifyingResults];

  // An early success leaves the existing appointment intact. An early failure
  // enters/continues relearning without contributing to performance history.
  if (isEarly && result.correct) {
    return {
      phase: state.phase,
      nextReviewDate: state.nextReviewDate,
      nextRetryAt: state.nextRetryAt,
      intervalDays: state.intervalDays,
      qualifiesForPerformance: false,
      qualifyingResults: priorQualifyingResults,
      appointmentTiming,
    };
  }

  if (state.phase === "RETRY") {
    if (isEarly) {
      return {
        phase: "RETRY",
        nextReviewDate: null,
        nextRetryAt: reviewedAt.add({ minutes: REVIEW_SCHEDULER_TRANSITION_POLICY.retryDelayMinutes }),
        intervalDays: state.intervalDays,
        qualifiesForPerformance: false,
        qualifyingResults: priorQualifyingResults,
        appointmentTiming,
      };
    }

    if (result.correct) {
      return {
        phase: "STEP_1",
        nextReviewDate: addLocalDays(reviewedAt, REVIEW_SCHEDULER_TRANSITION_POLICY.introductoryIntervals.STEP_1, timeZone),
        nextRetryAt: null,
        intervalDays: REVIEW_SCHEDULER_TRANSITION_POLICY.introductoryIntervals.STEP_1,
        qualifiesForPerformance: false,
        qualifyingResults: priorQualifyingResults,
        appointmentTiming,
      };
    }

    return {
      phase: "RETRY",
      nextReviewDate: null,
      nextRetryAt: reviewedAt.add({ minutes: REVIEW_SCHEDULER_TRANSITION_POLICY.retryDelayMinutes }),
      intervalDays: state.intervalDays,
      qualifiesForPerformance: false,
      qualifyingResults: priorQualifyingResults,
      appointmentTiming,
    };
  }

  if (!result.correct) {
    return {
      phase: "RETRY",
      nextReviewDate: null,
      nextRetryAt: reviewedAt.add({ minutes: REVIEW_SCHEDULER_TRANSITION_POLICY.retryDelayMinutes }),
      intervalDays: state.intervalDays,
      qualifiesForPerformance,
      qualifyingResults,
      appointmentTiming,
    };
  }

  switch (state.phase) {
    case "NEW":
      return {
        phase: "STEP_1",
        nextReviewDate: addLocalDays(reviewedAt, REVIEW_SCHEDULER_TRANSITION_POLICY.introductoryIntervals.STEP_1, timeZone),
        nextRetryAt: null,
        intervalDays: REVIEW_SCHEDULER_TRANSITION_POLICY.introductoryIntervals.STEP_1,
        qualifiesForPerformance: false,
        qualifyingResults,
        appointmentTiming,
      };
    case "STEP_1":
      return {
        phase: "STEP_3",
        nextReviewDate: addLocalDays(reviewedAt, REVIEW_SCHEDULER_TRANSITION_POLICY.introductoryIntervals.STEP_3, timeZone),
        nextRetryAt: null,
        intervalDays: REVIEW_SCHEDULER_TRANSITION_POLICY.introductoryIntervals.STEP_3,
        qualifiesForPerformance,
        qualifyingResults,
        appointmentTiming,
      };
    case "STEP_3":
      return {
        phase: "STEP_7",
        nextReviewDate: addLocalDays(reviewedAt, REVIEW_SCHEDULER_TRANSITION_POLICY.introductoryIntervals.STEP_7, timeZone),
        nextRetryAt: null,
        intervalDays: REVIEW_SCHEDULER_TRANSITION_POLICY.introductoryIntervals.STEP_7,
        qualifiesForPerformance,
        qualifyingResults,
        appointmentTiming,
      };
    case "STEP_7": {
      const intervalDays = calculateNextInterval(
        REVIEW_SCHEDULER_TRANSITION_POLICY.introductoryIntervals.STEP_7,
        qualifyingResults,
        result.confidence,
      );
      return {
        phase: "ADAPTIVE",
        nextReviewDate: addLocalDays(reviewedAt, intervalDays, timeZone),
        nextRetryAt: null,
        intervalDays,
        qualifiesForPerformance,
        qualifyingResults,
        appointmentTiming,
      };
    }
    case "ADAPTIVE": {
      if (!state.intervalDays) throw new RangeError("ADAPTIVE review state requires an assigned interval.");
      const intervalDays = calculateNextInterval(state.intervalDays, qualifyingResults, result.confidence);
      return {
        phase: "ADAPTIVE",
        nextReviewDate: addLocalDays(reviewedAt, intervalDays, timeZone),
        nextRetryAt: null,
        intervalDays,
        qualifiesForPerformance,
        qualifyingResults,
        appointmentTiming,
      };
    }
  }
}
