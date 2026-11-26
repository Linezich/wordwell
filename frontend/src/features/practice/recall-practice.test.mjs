import assert from "node:assert/strict";
import { createRecallActions } from "./recall-actions.ts";
import { createRecallAttempt, RecallAttempt } from "./recall-attempt.ts";
import { refreshRecallData } from "./recall-refresh.ts";
import { practiceStatusForWord } from "./practice-status.ts";
import { createApiClient } from "../../shared/api/http.ts";

const cases = [];
function test(name, run) {
  cases.push({ name, run });
}

const appointment = {
  word: { id: "word-1", text: "example", languageId: "en", level: null },
  phase: "STEP_1",
  intervalDays: 1,
  appointmentType: "DAY",
  nextReviewDate: "2026-10-17",
  nextRetryAt: null,
  daysUntil: 1,
  timeZone: "Asia/Tehran",
};

test("show meaning and skip do not submit a practice event", () => {
  let submissions = 0;
  let shown = 0;
  let skipped = 0;
  const actions = createRecallActions({
    response: () => "",
    confidence: () => undefined,
    showMeaning: () => { shown += 1; },
    skip: () => { skipped += 1; },
    submit: () => { submissions += 1; },
  });

  actions.showMeaning();
  actions.skip();

  assert.equal(shown, 1);
  assert.equal(skipped, 1);
  assert.equal(submissions, 0);
});

test("self-assessment actions submit true/false with the learner response", () => {
  const submissions = [];
  let key = 0;
  const actions = createRecallActions({
    response: () => "  معنی واژه  ",
    confidence: () => "HIGH",
    showMeaning: () => undefined,
    skip: () => undefined,
    submit: (correct, response, confidence) => submissions.push(
      createRecallAttempt("word-1", correct, response, confidence, () => `key-${++key}`),
    ),
  });

  actions.remembered();
  actions.notRemembered();

  assert.deepEqual(submissions, [
    {
      wordId: "word-1",
      idempotencyKey: "key-1",
      activityType: "RECALL",
      payloadVersion: 1,
      result: { correct: true, response: "  معنی واژه  ", confidence: "HIGH" },
    },
    {
      wordId: "word-1",
      idempotencyKey: "key-2",
      activityType: "RECALL",
      payloadVersion: 1,
      result: { correct: false, response: "  معنی واژه  ", confidence: "HIGH" },
    },
  ]);
});

test("confidence is omitted unless the learner chooses one", () => {
  const payload = createRecallAttempt("word-1", true, " meaning ", undefined, () => "key-1");
  assert.deepEqual(payload.result, { correct: true, response: " meaning " });
  assert.deepEqual(createRecallAttempt("word-1", true, "  ", undefined).result, { correct: true });
});

test("rapid repeated submissions create one logical attempt", async () => {
  const attempt = new RecallAttempt();
  const payload = createRecallAttempt("word-1", true, "meaning", undefined, () => "key-1");
  let sendCount = 0;
  let finish;
  const send = () => {
    sendCount += 1;
    return new Promise((resolve) => { finish = resolve; });
  };

  const first = attempt.submit(() => payload, send);
  const second = await attempt.submit(() => createRecallAttempt("word-1", false, ""), send);
  finish();
  assert.equal(await first, true);
  assert.equal(second, false);
  assert.equal(sendCount, 1);
});

test("a failed save retries with the exact frozen payload and idempotency key", async () => {
  const attempt = new RecallAttempt();
  const sent = [];
  let payloadCreations = 0;
  const makePayload = () => {
    payloadCreations += 1;
    return createRecallAttempt("word-1", false, "not sure", "LOW", () => "stable-key");
  };
  const send = async (payload) => {
    sent.push(payload);
    if (sent.length === 1) throw new Error("Network unavailable");
  };

  await assert.rejects(attempt.submit(makePayload, send), /Network unavailable/);
  assert.equal(attempt.saved, false);
  await attempt.submit(makePayload, send);

  assert.equal(payloadCreations, 1);
  assert.equal(sent.length, 2);
  assert.strictEqual(sent[0], sent[1]);
  assert.equal(sent[0].idempotencyKey, "stable-key");
  assert.deepEqual(sent[0].result, { correct: false, response: "not sure", confidence: "LOW" });
});

test("a genuinely new attempt gets a fresh idempotency key", () => {
  const keys = ["attempt-1", "attempt-2"];
  const first = createRecallAttempt("word-1", true, "yes", undefined, () => keys.shift());
  const second = createRecallAttempt("word-1", false, "no", undefined, () => keys.shift());
  assert.notEqual(first.idempotencyKey, second.idempotencyKey);
});

test("successful practice refreshes history, queue, daily extras, and schedule", async () => {
  const calls = [];
  const result = await refreshRecallData("word-1", {
    history: () => { calls.push("history"); },
    queue: async () => { calls.push("queue"); },
    dailyExtras: async () => { calls.push("daily"); },
    schedule: async () => { calls.push("schedule"); return { items: [appointment] }; },
  });

  assert.deepEqual(calls.sort(), ["daily", "history", "queue", "schedule"]);
  assert.equal(result, appointment);
});

test("schedule refresh can retry without resubmitting an already-saved event", async () => {
  const attempt = new RecallAttempt();
  let eventCount = 0;
  await attempt.submit(
    () => createRecallAttempt("word-1", true, "meaning", undefined, () => "saved-key"),
    async () => { eventCount += 1; },
  );

  const refreshers = {
    history: () => undefined,
    queue: async () => undefined,
    dailyExtras: async () => undefined,
    schedule: async () => null,
  };
  await assert.rejects(refreshRecallData("word-1", refreshers), /Schedule refresh failed/);
  const refreshed = await refreshRecallData("word-1", {
    ...refreshers,
    schedule: async () => ({ items: [appointment] }),
  });
  await attempt.submit(() => createRecallAttempt("word-1", true, "meaning"), async () => { eventCount += 1; });

  assert.equal(refreshed, appointment);
  assert.equal(eventCount, 1);
});

test("practice status from another card never appears on the active card", () => {
  const empty = { response: "", saved: false };
  const statuses = {
    "word-1": { response: "old answer", saved: true },
  };

  assert.deepEqual(practiceStatusForWord(statuses, "word-2", empty), empty);
  assert.deepEqual(practiceStatusForWord(statuses, "word-1", empty), statuses["word-1"]);
  assert.deepEqual(practiceStatusForWord(statuses, null, empty), empty);
});

test("a transient refresh failure is retried without a page reload", async () => {
  let refreshCalls = 0;
  let protectedCalls = 0;
  const client = createApiClient(async (input) => {
    if (input === "/api/auth/refresh") {
      refreshCalls += 1;
      if (refreshCalls === 1) throw new TypeError("Network unavailable");
      return Response.json({ accessToken: "fresh-access" });
    }
    protectedCalls += 1;
    return protectedCalls === 1
      ? new Response(null, { status: 401 })
      : Response.json({ ok: true });
  });
  client.setTokens({ accessToken: "expired-access" });

  assert.deepEqual(await client.request("/api/private"), { ok: true });
  assert.equal(refreshCalls, 2);
  assert.equal(protectedCalls, 2);
  assert.equal(client.getTokens().accessToken, "fresh-access");
});

for (const { name, run } of cases) {
  await run();
  console.log(`✔ ${name}`);
}
