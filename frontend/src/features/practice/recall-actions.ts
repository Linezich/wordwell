import type { RecallConfidence } from "./types";

export function createRecallActions(input: {
  response: () => string;
  confidence: () => RecallConfidence | undefined;
  showMeaning: () => void;
  skip: () => void;
  submit: (correct: boolean, response: string, confidence?: RecallConfidence) => void;
}) {
  return {
    showMeaning: input.showMeaning,
    skip: input.skip,
    remembered: () => input.submit(true, input.response(), input.confidence()),
    notRemembered: () => input.submit(false, input.response(), input.confidence()),
  };
}
