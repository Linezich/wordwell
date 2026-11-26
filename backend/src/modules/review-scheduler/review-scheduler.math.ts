export type RecallConfidence = "LOW" | "MEDIUM" | "HIGH";

/** Experimental V1 interval policy; these values are not a validated memory model. */
export const REVIEW_SCHEDULER_MATH_POLICY = {
  recentResultLimit: 8,
  minimumIntervalDays: 1,
  maximumIntervalDays: 180,
  performancePriorSuccesses: 2,
  performancePriorResults: 4,
  performanceCenter: 0.5,
  performanceScale: 6,
  confidenceScale: 0.3,
  baseGrowth: 1.3,
  sigmoidGrowth: 1.7,
  confidenceAdjustment: {
    LOW: -1,
    MEDIUM: 0,
    HIGH: 1,
  },
} as const;

export function sigmoid(value: number): number {
  return 1 / (1 + Math.exp(-value));
}

/**
 * Calculate the next adaptive interval from qualifying results ordered oldest
 * to newest. The final result must be the current successful day-scale review.
 */
export function calculateNextInterval(
  previousIntervalDays: number,
  qualifyingResults: readonly boolean[],
  confidence: RecallConfidence = "MEDIUM",
): number {
  const policy = REVIEW_SCHEDULER_MATH_POLICY;

  if (
    !Number.isInteger(previousIntervalDays) ||
    previousIntervalDays < policy.minimumIntervalDays ||
    previousIntervalDays > policy.maximumIntervalDays
  ) {
    throw new RangeError(
      `Previous interval must be an integer between ${policy.minimumIntervalDays} and ${policy.maximumIntervalDays} days.`,
    );
  }

  if (!Array.isArray(qualifyingResults) || !qualifyingResults.every((result) => typeof result === "boolean")) {
    throw new TypeError("Qualifying results must be an array of boolean outcomes.");
  }

  if (qualifyingResults.length === 0 || qualifyingResults.at(-1) !== true) {
    throw new RangeError("Qualifying results must include the current successful review as the final result.");
  }

  if (!Object.hasOwn(policy.confidenceAdjustment, confidence)) {
    throw new RangeError("Confidence must be LOW, MEDIUM, or HIGH.");
  }
  const confidenceAdjustment = policy.confidenceAdjustment[confidence];

  const recentResults = qualifyingResults.slice(-policy.recentResultLimit);
  const successes = recentResults.filter(Boolean).length;
  const count = recentResults.length;
  const performance =
    (successes + policy.performancePriorSuccesses) /
    (count + policy.performancePriorResults);
  const z =
    policy.performanceScale * (performance - policy.performanceCenter) +
    policy.confidenceScale * confidenceAdjustment;
  const growth = policy.baseGrowth + policy.sigmoidGrowth * sigmoid(z);
  const nextInterval = Math.round(previousIntervalDays * growth);

  return Math.min(
    policy.maximumIntervalDays,
    Math.max(policy.minimumIntervalDays, nextInterval),
  );
}
