import { describe, expect, it } from "vitest";
import {
  calculateNextInterval,
  REVIEW_SCHEDULER_MATH_POLICY,
} from "./review-scheduler.math.ts";

describe("calculateNextInterval", () => {
  it("matches the proposed seven-day example and returns 17 days", () => {
    expect(calculateNextInterval(7, [false, true, true, true])).toBe(17);
  });

  it("uses only the latest eight qualifying results", () => {
    const latestEight = [false, false, false, false, true, true, true, true];
    const olderHistory = [true, true, true, true, ...latestEight];

    expect(calculateNextInterval(14, olderHistory)).toBe(
      calculateNextInterval(14, latestEight),
    );
  });

  it("treats omitted confidence as MEDIUM", () => {
    const results = [true, false, true, true];
    expect(calculateNextInterval(7, results)).toBe(
      calculateNextInterval(7, results, "MEDIUM"),
    );
  });

  it("rejects inherited object keys as confidence values", () => {
    expect(() => calculateNextInterval(7, [true], "toString" as never)).toThrow(
      "Confidence must be LOW, MEDIUM, or HIGH",
    );
  });

  it("increases the interval in order from LOW through MEDIUM to HIGH confidence", () => {
    const results = Array.from({ length: 8 }, () => true);
    const low = calculateNextInterval(30, results, "LOW");
    const medium = calculateNextInterval(30, results, "MEDIUM");
    const high = calculateNextInterval(30, results, "HIGH");

    expect(low).toBeLessThan(medium);
    expect(medium).toBeLessThan(high);
  });

  it("caps the result at the configured maximum interval", () => {
    const interval = calculateNextInterval(
      REVIEW_SCHEDULER_MATH_POLICY.maximumIntervalDays,
      Array.from({ length: 8 }, () => true),
      "HIGH",
    );

    expect(interval).toBe(REVIEW_SCHEDULER_MATH_POLICY.maximumIntervalDays);
  });

  it.each([0, -1, 181, 1.5, Number.NaN, Number.POSITIVE_INFINITY])(
    "rejects invalid previous interval %s using configured limits",
    (previousInterval) => {
      expect(() => calculateNextInterval(previousInterval, [true])).toThrow(
        `between ${REVIEW_SCHEDULER_MATH_POLICY.minimumIntervalDays} and ${REVIEW_SCHEDULER_MATH_POLICY.maximumIntervalDays} days`,
      );
    },
  );

  it.each([
    { label: "missing", results: [] },
    { label: "incorrect", results: [true, false] },
  ])("rejects a $label current qualifying result", ({ results }) => {
    expect(() => calculateNextInterval(7, results)).toThrow(
      "current successful review as the final result",
    );
  });
});
