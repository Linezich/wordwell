import { isSimpleLessonQuiz, isSupersededLessonQuiz } from "../lesson/simple-lesson.utils.ts";
import { Temporal } from "@js-temporal/polyfill";
import { AppError } from "../../../../errors/app-error.ts";
import { db } from "../../../../prisma/db.ts";
import { assertCourseMutationAccess, canEditCourse, canViewCourse, getLessonForViewer } from "../../course-access.service.ts";
import type {
  attachExerciseSchema,
  exerciseQuestionSchema,
  exerciseSchema,
  submitExerciseAttemptSchema,
  updateExerciseSchema,
} from "./exercise.validation.ts";
import type { z } from "zod";

type ExerciseInput = z.infer<typeof exerciseSchema>;
type ExerciseUpdateInput = z.infer<typeof updateExerciseSchema>;
type QuestionInput = z.infer<typeof exerciseQuestionSchema>;
type AttemptInput = z.infer<typeof submitExerciseAttemptSchema>;
type AttachInput = z.infer<typeof attachExerciseSchema>;
type JsonValue = string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };
type TransactionClient = Parameters<Parameters<typeof db.transaction>[0]>[0];

function encodeJsonValue(value: JsonValue): Record<string, JsonValue> {
  return { value };
}

function decodeJsonValue(value: unknown): JsonValue {
  if (value && typeof value === "object" && !Array.isArray(value) && "value" in value) {
    return (value as { value: JsonValue }).value;
  }
  return value as JsonValue;
}

const supportedTypeCodes = new Set([
  "MULTIPLE_CHOICE", "FILL_BLANK", "MATCHING", "TRANSLATION", "LISTENING",
]);

async function getExerciseOrThrow(exerciseId: string) {
  const exercise = await db.orm.public.Exercise.where({ id: exerciseId }).first();
  if (!exercise || exercise.type === "VOCABULARY_AUTHORING") throw new AppError(404, "Exercise not found");
  return exercise;
}

async function getLessonCourseId(lessonId: string) {
  const lesson = await db.orm.public.Lesson.where({ id: lessonId }).first();
  if (!lesson) throw new AppError(404, "Lesson not found");
  const module = await db.orm.public.CourseModule.where({ id: lesson.moduleId }).first();
  if (!module) throw new AppError(404, "Course module not found");
  return module.courseId;
}

function inferTypeCode(input: ExerciseInput): string {
  if (input.exerciseTypeCode) return input.exerciseTypeCode;
  if (supportedTypeCodes.has(input.type)) return input.type;
  const dataType = input.data.type;
  if (typeof dataType === "string" && supportedTypeCodes.has(dataType)) return dataType;
  if (input.type === "LISTENING" || input.type === "TRANSLATION") return input.type;
  return "MULTIPLE_CHOICE";
}

async function getExerciseTypeOrThrow(code: string) {
  const exerciseType = await db.orm.public.ExerciseType.where({ code }).first();
  if (!exerciseType) throw new AppError(400, "Exercise type is not configured");
  return exerciseType;
}

export async function createExerciseForLesson(lessonId: string, input: ExerciseInput, userId: string) {
  if ("simpleLessonQuiz" in input.data || "superseded" in input.data) throw new AppError(400, "Lesson quiz metadata is managed by the lesson content editor.");
  const courseId = await getLessonCourseId(lessonId);
  const exerciseType = await getExerciseTypeOrThrow(inferTypeCode(input));
  const typeCode = exerciseType.code;
  const title = input.title ?? (typeof input.data.question === "string" ? input.data.question : `${typeCode.replaceAll("_", " ")} exercise`);
  return db.transaction(async (tx) => {
    await assertCourseMutationAccess(tx, courseId, userId, ["OWNER", "EDITOR"]);
    const assignments = await tx.orm.public.LessonExercise.where({ lessonId }).all();
    const order = input.order ?? (assignments.length === 0 ? 0 : Math.max(...assignments.map((assignment) => assignment.order)) + 1);
    const exercise = await tx.orm.public.Exercise.create({
      lessonId,
      title,
      description: input.description,
      type: typeCode,
      typeId: exerciseType.id,
      difficulty: input.difficulty,
      order,
      status: "DRAFT",
      data: input.data,
    });
    await tx.orm.public.LessonExercise.create({
      lessonId,
      exerciseId: exercise.id,
      order,
    });
    return exercise;
  });
}

function inferUpdateTypeCode(input: ExerciseUpdateInput, existingType: string) {
  if (input.exerciseTypeCode) return input.exerciseTypeCode;
  if (input.type && supportedTypeCodes.has(input.type)) return input.type;
  if (!input.type) return existingType;
  return input.type === "LISTENING" || input.type === "TRANSLATION" ? input.type : "MULTIPLE_CHOICE";
}

async function assertExerciseEditable(exerciseId: string, userId: string) {
  const courseIds = await getExerciseCourseIds(exerciseId);
  await db.transaction(async (tx) => assertExerciseEditableInTransaction(tx, courseIds, userId));
}

async function getExerciseCourseIds(exerciseId: string, mustBeAttached = true): Promise<string[]> {
  const exercise = await getExerciseOrThrow(exerciseId);
  if (isSimpleLessonQuiz(exercise.data)) throw new AppError(409, "Edit this quiz through the lesson content editor.");
  const courseIds = new Set<string>();
  if (exercise.lessonId) courseIds.add(await getLessonCourseId(exercise.lessonId));

  const assignments = await db.orm.public.LessonExercise.where({ exerciseId }).all();
  for (const assignment of assignments) courseIds.add(await getLessonCourseId(assignment.lessonId));
  if (mustBeAttached && courseIds.size === 0) throw new AppError(403, "Exercise is not attached to a course you can edit");
  return [...courseIds].sort();
}

async function assertExerciseEditableInTransaction(tx: TransactionClient, courseIds: string[], userId: string): Promise<void> {
  for (const courseId of courseIds) {
    await assertCourseMutationAccess(tx, courseId, userId, ["OWNER", "EDITOR"]);
  }
}

export async function updateExercise(exerciseId: string, input: ExerciseUpdateInput, userId: string) {
  if (input.data && ("simpleLessonQuiz" in input.data || "superseded" in input.data)) throw new AppError(400, "Lesson quiz metadata is managed by the lesson content editor.");
  const courseIds = await getExerciseCourseIds(exerciseId);
  const exercise = await getExerciseOrThrow(exerciseId);
  const updates: Record<string, unknown> = { ...input };
  delete updates.exerciseTypeCode;
  if (input.type !== undefined || input.exerciseTypeCode !== undefined) {
    const exerciseType = await getExerciseTypeOrThrow(inferUpdateTypeCode(input, exercise.type));
    updates.type = exerciseType.code;
    updates.typeId = exerciseType.id;
  }

  return db.transaction(async (tx) => {
    await assertExerciseEditableInTransaction(tx, courseIds, userId);
    const assignments = input.order === undefined
      ? []
      : await tx.orm.public.LessonExercise.where({ exerciseId }).all();
    for (const assignment of assignments) {
      const conflict = await tx.orm.public.LessonExercise
        .where({ lessonId: assignment.lessonId, order: input.order! })
        .first();
      if (conflict && conflict.exerciseId !== exerciseId) {
        throw new AppError(409, "An exercise already uses this order in one of its lessons");
      }
    }
    const updated = await tx.orm.public.Exercise.where({ id: exerciseId }).update(updates);
    for (const assignment of assignments) {
      await tx.orm.public.LessonExercise.where({ id: assignment.id }).update({ order: input.order! });
    }
    return updated;
  });
}

export async function publishExercise(exerciseId: string, userId: string) {
  const courseIds = await getExerciseCourseIds(exerciseId);
  return db.transaction(async (tx) => {
    await assertExerciseEditableInTransaction(tx, courseIds, userId);
    return tx.orm.public.Exercise.where({ id: exerciseId }).update({ status: "PUBLISHED" });
  });
}

export async function deleteExercise(exerciseId: string, userId: string) {
  const courseIds = await getExerciseCourseIds(exerciseId);
  return db.transaction(async (tx) => {
    await assertExerciseEditableInTransaction(tx, courseIds, userId);
    if (await tx.orm.public.ExerciseAttempt.where({ exerciseId }).first()) {
      throw new AppError(409, "Exercise has learner attempts and cannot be deleted");
    }
    const questions = await tx.orm.public.ExerciseQuestion.where({ exerciseId }).all();
    for (const question of questions) await tx.orm.public.ExerciseQuestion.where({ id: question.id }).delete();
    await tx.orm.public.LessonExercise.where({ exerciseId }).delete();
    await tx.orm.public.Exercise.where({ id: exerciseId }).delete();
    return { success: true };
  });
}

async function getLessonExercises(lessonId: string) {
  const [assignments, legacyExercises] = await Promise.all([
    db.orm.public.LessonExercise.where({ lessonId }).orderBy((assignment) => assignment.order.asc()).all(),
    db.orm.public.Exercise.where({ lessonId }).orderBy((exercise) => exercise.createdAt.asc()).all(),
  ]);
  const byId = new Map(legacyExercises.map((exercise) => [exercise.id, exercise]));
  const exercises = [];

  for (const assignment of assignments) {
    const exercise = byId.get(assignment.exerciseId) ?? await db.orm.public.Exercise.where({ id: assignment.exerciseId }).first();
    if (exercise) {
      exercises.push({ ...exercise, lessonOrder: assignment.order });
      byId.delete(exercise.id);
    }
  }

  for (const exercise of byId.values()) exercises.push({ ...exercise, lessonOrder: exercises.length });
  return exercises;
}

const answerKeyNames = new Set([
  "answer",
  "answers",
  "acceptedanswer",
  "acceptedanswers",
  "answerkey",
  "answerkeys",
  "correct",
  "correctanswer",
  "correctanswers",
  "correctindex",
  "correctindices",
  "correctoption",
  "correctoptions",
  "expectedanswer",
  "expectedanswers",
  "iscorrect",
  "rightanswer",
  "rightanswers",
  "solution",
  "solutions",
  "validanswer",
  "validanswers",
]);

const matchingAnswerKeyNames = new Set([
  "answer", "correct", "match", "right", "target", "translation", "value",
]);

function redactAnswerData(value: JsonValue): JsonValue {
  if (Array.isArray(value)) return value.map(redactAnswerData);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value)
      .filter(([key]) => !answerKeyNames.has(key.replace(/[^a-z0-9]/gi, "").toLowerCase()))
      .map(([key, nested]) => [key, redactAnswerData(nested)]));
  }
  return value;
}

function redactQuestionAnswerConfig(questionType: string, value: JsonValue): JsonValue {
  const redacted = redactAnswerData(value);
  if (questionType !== "MATCHING" || !redacted || typeof redacted !== "object" || Array.isArray(redacted)) return redacted;
  const pairs = (redacted as Record<string, JsonValue>).pairs;
  if (!Array.isArray(pairs)) return redacted;
  return {
    ...(redacted as Record<string, JsonValue>),
    pairs: pairs.map((pair) => {
      if (!pair || typeof pair !== "object" || Array.isArray(pair)) return pair;
      return Object.fromEntries(Object.entries(pair)
        .filter(([key]) => !matchingAnswerKeyNames.has(key.replace(/[^a-z0-9]/gi, "").toLowerCase())));
    }),
  };
}

export async function listLessonExercises(lessonId: string, userId: string) {
  const { module } = await getLessonForViewer(lessonId, userId);
  let exercises = (await getLessonExercises(lessonId)).filter((exercise) => !isSupersededLessonQuiz(exercise.data));
  const isCourseMember = await canViewCourse(module.courseId, userId);
  const canViewAnswerKeys = await canEditCourse(module.courseId, userId);
  if (!isCourseMember) exercises = exercises.filter((exercise) => exercise.status === "PUBLISHED");
  if (canViewAnswerKeys) return exercises;
  return exercises.map((exercise) => ({
    ...exercise,
    data: redactQuestionAnswerConfig(exercise.type, exercise.data as JsonValue),
  }));
}

export async function attachExerciseToLesson(
  lessonId: string,
  exerciseId: string,
  input: AttachInput,
  userId: string,
) {
  const targetCourseId = await getLessonCourseId(lessonId);
  const courseIds = new Set(await getExerciseCourseIds(exerciseId, false));
  courseIds.add(targetCourseId);
  return db.transaction(async (tx) => {
    await assertExerciseEditableInTransaction(tx, [...courseIds].sort(), userId);
    const currentExercise = await tx.orm.public.Exercise.where({ id: exerciseId }).first();
    if (!currentExercise) throw new AppError(404, "Exercise not found");
    const existing = await tx.orm.public.LessonExercise.where({ lessonId, exerciseId }).first();
    if (existing) throw new AppError(409, "Exercise is already attached to this lesson");
    const legacyAssignment = currentExercise.lessonId === lessonId;
    if (legacyAssignment) throw new AppError(409, "Exercise is already attached to this lesson");
    const assignments = await tx.orm.public.LessonExercise.where({ lessonId }).all();
    const order = input.order ?? (assignments.length === 0 ? 0 : Math.max(...assignments.map((assignment) => assignment.order)) + 1);
    if (await tx.orm.public.LessonExercise.where({ lessonId, order }).first()) {
      throw new AppError(409, "An exercise already uses this order");
    }
    return tx.orm.public.LessonExercise.create({ lessonId, exerciseId, order });
  });
}

export async function listExerciseTypes() {
  const exerciseTypes = await db.orm.public.ExerciseType.orderBy((exerciseType) => exerciseType.name.asc()).all();
  return exerciseTypes.filter((exerciseType) => supportedTypeCodes.has(exerciseType.code));
}

export async function createExerciseQuestion(exerciseId: string, input: QuestionInput, userId: string) {
  const courseIds = await getExerciseCourseIds(exerciseId);
  const question = await db.transaction(async (tx) => {
    await assertExerciseEditableInTransaction(tx, courseIds, userId);
    const existing = await tx.orm.public.ExerciseQuestion.where({ exerciseId, order: input.order }).first();
    if (existing) throw new AppError(409, "A question already uses this order");
    return tx.orm.public.ExerciseQuestion.create({
      exerciseId,
      prompt: input.question,
      questionType: input.questionType,
      answerConfig: input.answerConfig,
      correctAnswer: encodeJsonValue(input.correctAnswer),
      order: input.order,
    });
  });
  return {
    ...question,
    question: question.prompt,
    answerConfig: question.answerConfig,
    correctAnswer: decodeJsonValue(question.correctAnswer),
  };
}

export async function listExerciseQuestions(exerciseId: string, userId: string) {
  await assertExerciseEditable(exerciseId, userId);
  const questions = await db.orm.public.ExerciseQuestion.where({ exerciseId }).orderBy((question) => question.order.asc()).all();
  return questions.map((question) => ({
    ...question,
    question: question.prompt,
    answerConfig: question.answerConfig,
    correctAnswer: decodeJsonValue(question.correctAnswer),
  }));
}

export async function listLessonExerciseQuestions(lessonId: string, exerciseId: string, userId: string) {
  const exercise = await getExerciseForLesson(lessonId, exerciseId, userId);
  const { module } = await getLessonForViewer(lessonId, userId);
  const isCourseMember = await canViewCourse(module.courseId, userId);
  const canViewAnswerKeys = await canEditCourse(module.courseId, userId);
  if (!isCourseMember && exercise.status !== "PUBLISHED") throw new AppError(404, "Exercise not found");
  const questions = await db.orm.public.ExerciseQuestion.where({ exerciseId }).orderBy((question) => question.order.asc()).all();
  return questions.map((question) => ({
    id: question.id,
    exerciseId: question.exerciseId,
    question: question.prompt,
    questionType: question.questionType,
    answerConfig: canViewAnswerKeys
      ? question.answerConfig
      : redactQuestionAnswerConfig(question.questionType, question.answerConfig as JsonValue),
    order: question.order,
    ...(canViewAnswerKeys ? { correctAnswer: decodeJsonValue(question.correctAnswer) } : {}),
  }));
}

async function getExerciseForLesson(lessonId: string, exerciseId: string, userId: string) {
  const exercise = await getExerciseOrThrow(exerciseId);
  const { module } = await getLessonForViewer(lessonId, userId);
  const assignment = await db.orm.public.LessonExercise.where({ lessonId, exerciseId }).first();
  if (!assignment && exercise.lessonId !== lessonId) throw new AppError(404, "Exercise not found in this lesson");
  if (!(await canViewCourse(module.courseId, userId)) && exercise.status !== "PUBLISHED") {
    throw new AppError(404, "Exercise not found");
  }
  return exercise;
}

function safeQuestion(question: {
  id: string;
  exerciseId: string;
  prompt: string;
  questionType: string;
  answerConfig: unknown;
  order: number;
}) {
  return {
    id: question.id,
    exerciseId: question.exerciseId,
    prompt: question.prompt,
    metadata: redactQuestionAnswerConfig(question.questionType, question.answerConfig as JsonValue),
    order: question.order,
  };
}

export async function startExerciseAttempt(lessonId: string, exerciseId: string, userId: string) {
  const exercise = await getExerciseForLesson(lessonId, exerciseId, userId);
  if (isSupersededLessonQuiz(exercise.data)) throw new AppError(409, "This lesson quiz has changed. Reload the lesson to start the current version.");
  const questions = await db.orm.public.ExerciseQuestion.where({ exerciseId })
    .orderBy((question) => question.order.asc()).all();
  if (questions.length === 0) throw new AppError(400, "Exercise has no questions");

  const attempt = await db.orm.public.ExerciseAttempt.create({
    userId,
    exerciseId,
    lessonId,
    totalQuestions: questions.length,
    status: "IN_PROGRESS",
  });
  return { ...attempt, questions: questions.map(safeQuestion) };
}

function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b));
    return `{${entries.map(([key, nested]) => `${JSON.stringify(key)}:${canonicalJson(nested)}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

export async function submitExerciseAttempt(attemptId: string, userId: string, input: AttemptInput) {
  const attempt = await db.orm.public.ExerciseAttempt.where({ id: attemptId, userId }).first();
  if (!attempt) throw new AppError(404, "Exercise attempt not found");
  if (attempt.status !== "IN_PROGRESS") throw new AppError(409, "Exercise attempt is already completed");

  await getExerciseForLesson(attempt.lessonId, attempt.exerciseId, userId);
  const questions = await db.orm.public.ExerciseQuestion.where({ exerciseId: attempt.exerciseId })
    .orderBy((question) => question.order.asc()).all();
  const questionIds = new Set(questions.map((question) => question.id));
  const answersByQuestionId = new Map(input.answers.map((answer) => [answer.questionId, answer.answer]));
  if (answersByQuestionId.size !== questions.length || questions.some((question) => !answersByQuestionId.has(question.id))) {
    throw new AppError(400, "Answers must include each exercise question exactly once");
  }
  if (input.answers.some((answer) => !questionIds.has(answer.questionId))) {
    throw new AppError(400, "An answer references a question outside this exercise");
  }

  const answerRecords = questions.map((question) => {
    const answer = answersByQuestionId.get(question.id)!;
    return {
      questionId: question.id,
      answer,
      isCorrect: canonicalJson(answer) === canonicalJson(decodeJsonValue(question.correctAnswer)),
    };
  });
  const correctAnswers = answerRecords.filter((answer) => answer.isCorrect).length;
  const score = Math.round((correctAnswers / questions.length) * 100);
  const completedAt = Temporal.Now.instant();

  const result = await db.transaction(async (tx) => {
    // Serialize submissions on the attempt row. This no-op update acquires a
    // PostgreSQL row lock without changing the attempt's lifecycle state.
    // Re-read status only after acquiring the lock, since the initial read
    // above may have happened before another submission committed.
    const locked = await tx.orm.public.ExerciseAttempt
      .where({ id: attemptId, userId })
      .update({ totalQuestions: attempt.totalQuestions });
    if (!locked) return null;

    const current = await tx.orm.public.ExerciseAttempt
      .where({ id: attemptId, userId })
      .select("status")
      .first();
    if (current?.status !== "IN_PROGRESS") return null;

    const updated = await tx.orm.public.ExerciseAttempt
      .where({ id: attemptId, userId, status: "IN_PROGRESS" })
      .update({
        status: "COMPLETED",
        correctAnswers,
        totalQuestions: questions.length,
        score,
        completedAt,
      });
    // Return a conflict marker instead of throwing inside the transaction.
    // This lets the transaction close normally and keeps AppError handling at
    // the HTTP boundary, while ensuring a losing request records no answers.
    if (!updated) return null;
    const recordedAnswers = [];
    for (const answer of answerRecords) {
      // The JSON codec expects an object at the root. Wrap arbitrary submitted
      // JSON (which may be a string, number, boolean, or array) for storage,
      // then unwrap it so the API preserves the submitted answer shape.
      const recorded = await tx.orm.public.ExerciseAttemptAnswer.create({
        attemptId,
        ...answer,
        answer: encodeJsonValue(answer.answer),
      });
      recordedAnswers.push({ ...recorded, answer: decodeJsonValue(recorded.answer) });
    }
    return { ...updated, answers: recordedAnswers };
  });
  if (!result) throw new AppError(409, "Exercise attempt is already completed");
  return result;
}

export async function getMyExerciseAttempts(userId: string) {
  return db.orm.public.ExerciseAttempt.where({ userId })
    .orderBy((attempt) => attempt.createdAt.desc()).all();
}

export async function recommendExerciseType(lessonId: string, userId: string) {
  await getLessonForViewer(lessonId, userId);
  const exercises = await getLessonExercises(lessonId);
  const exerciseTypesById = new Map<string, { id: string; code: string; name: string }>();
  for (const exercise of exercises) {
    if (!exercise.typeId) continue;
    const type = await db.orm.public.ExerciseType.where({ id: exercise.typeId }).first();
    if (type) exerciseTypesById.set(type.id, type);
  }
  const availableTypes = [...exerciseTypesById.values()];
  if (availableTypes.length === 0) return { strategy: "NO_EXERCISES", recommendedType: null };

  const typeIds = new Set(availableTypes.map((type) => type.id));
  const attempts = await db.orm.public.ExerciseAttempt.where({ lessonId, userId, status: "COMPLETED" }).all();
  const scoreGroups = new Map<string, number[]>();
  for (const attempt of attempts) {
    const exercise = await db.orm.public.Exercise.where({ id: attempt.exerciseId }).first();
    if (attempt.score === null || !exercise?.typeId || !typeIds.has(exercise.typeId)) continue;
    const group = scoreGroups.get(exercise.typeId) ?? [];
    group.push(attempt.score);
    scoreGroups.set(exercise.typeId, group);
  }

  const untried = availableTypes.filter((type) => !scoreGroups.has(type.id));
  if (attempts.length === 0 || untried.length > 0) {
    const candidates = attempts.length === 0 ? availableTypes : untried;
    const selected = candidates[Math.floor(Math.random() * candidates.length)]!;
    return { strategy: "RANDOM_EXPLORATION", recommendedType: selected };
  }

  const averages = availableTypes.map((type) => {
    const scores = scoreGroups.get(type.id) ?? [];
    return { type, average: scores.reduce((sum, score) => sum + score, 0) / Math.max(scores.length, 1) };
  });
  const weakestScore = Math.min(...averages.map(({ average }) => average));
  const weakest = averages.filter(({ average }) => average === weakestScore).map(({ type }) => type);
  return {
    strategy: "FOCUS_WEAKEST_TYPE",
    recommendedType: weakest[Math.floor(Math.random() * weakest.length)]!,
  };
}
