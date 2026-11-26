import "dotenv/config";
import { randomUUID } from "node:crypto";
import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import app from "../../../../app.ts";
import { seed } from "../../../../prisma/seed.ts";
import { db } from "../../../../prisma/db.ts";
import { assignRole } from "../../../../tests/helpers/assign-test-role.ts";
import { cleanupDatabase } from "../../../../tests/helpers/cleanup.ts";

describe("Exercises and questions", () => {
  const password = "password123";
  let owner: { id: string; token: string };

  async function createUser(prefix: string, editor = false) {
    const unique = randomUUID().replaceAll("-", "");
    const credentials = {
      email: `${prefix}-${unique}@test.com`,
      username: `${prefix.replace(/[^a-zA-Z0-9_]/g, "_").slice(0, 14)}_${unique.slice(0, 12)}`,
      password,
    };
    const registered = await request(app).post("/api/auth/register").send(credentials);
    expect(registered.status).toBe(201);
    const id = registered.body.user.id as string;
    if (editor) await assignRole(id, "EDITOR");
    const login = await request(app).post("/api/auth/login").send({ email: credentials.email, password });
    expect(login.status).toBe(200);
    return { id, token: login.body.accessToken as string };
  }

  async function createLesson(token: string) {
    const course = await request(app).post("/api/courses")
      .set("Authorization", `Bearer ${token}`).send({ title: "Exercise test course" });
    expect(course.status).toBe(201);
    const module = await request(app).post(`/api/courses/${course.body.id}/modules`)
      .set("Authorization", `Bearer ${token}`).send({ title: "Exercise module", order: 1 });
    expect(module.status).toBe(201);
    const lesson = await request(app).post(`/api/course-modules/${module.body.id}/lessons`)
      .set("Authorization", `Bearer ${token}`).send({ title: "Exercise lesson", order: 1 });
    expect(lesson.status).toBe(201);
    return {
      courseId: course.body.id as string,
      moduleId: module.body.id as string,
      lessonId: lesson.body.id as string,
    };
  }

  async function publishLesson(token: string, courseId: string, moduleId: string, lessonId: string) {
    const course = await request(app).post(`/api/courses/${courseId}/publish`)
      .set("Authorization", `Bearer ${token}`);
    const module = await request(app).post(`/api/course-modules/${moduleId}/publish`)
      .set("Authorization", `Bearer ${token}`);
    const lesson = await request(app).post(`/api/lessons/${lessonId}/publish`)
      .set("Authorization", `Bearer ${token}`);
    expect(course.status).toBe(200);
    expect(module.status).toBe(200);
    expect(lesson.status).toBe(200);
  }

  async function createExercise(token: string, lessonId: string, input: Record<string, unknown> = {}) {
    return request(app).post(`/api/lessons/${lessonId}/exercises`)
      .set("Authorization", `Bearer ${token}`)
      .send({ title: "Choose the meaning", type: "MULTIPLE_CHOICE", difficulty: "BEGINNER", order: 1, ...input });
  }

  beforeEach(async () => {
    await cleanupDatabase();
    await seed();
    owner = await createUser("exercise-owner", true);
  });

  it("lets an editor create an exercise in a lesson", async () => {
    const { lessonId } = await createLesson(owner.token);
    const created = await createExercise(owner.token, lessonId);
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({
      title: "Choose the meaning",
      type: "MULTIPLE_CHOICE",
      difficulty: "BEGINNER",
      status: "DRAFT",
      order: 1,
      lessonId,
    });
  });

  it("lets the course editor update an exercise", async () => {
    const { lessonId } = await createLesson(owner.token);
    const created = await createExercise(owner.token, lessonId);
    const updated = await request(app).patch(`/api/exercises/${created.body.id}`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ title: "Updated title", description: "Updated description", difficulty: "INTERMEDIATE" });
    expect(updated.status).toBe(200);
    expect(updated.body).toMatchObject({ title: "Updated title", description: "Updated description", difficulty: "INTERMEDIATE" });
  });

  it("lets the course editor delete an exercise", async () => {
    const { lessonId } = await createLesson(owner.token);
    const created = await createExercise(owner.token, lessonId);
    const deleted = await request(app).delete(`/api/exercises/${created.body.id}`)
      .set("Authorization", `Bearer ${owner.token}`);
    expect(deleted.status).toBe(200);
    expect(deleted.body).toEqual({ success: true });
    const list = await request(app).get(`/api/lessons/${lessonId}/exercises`)
      .set("Authorization", `Bearer ${owner.token}`);
    expect(list.body).toHaveLength(0);
  });

  it("lets the editor create and list ordered questions with answer configuration", async () => {
    const { lessonId } = await createLesson(owner.token);
    const exercise = await createExercise(owner.token, lessonId);
    const created = await request(app).post(`/api/exercises/${exercise.body.id}/questions`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({
        question: "Apple means?",
        questionType: "MULTIPLE_CHOICE",
        answerConfig: { options: ["fruit", "animal"] },
        correctAnswer: "fruit",
        order: 1,
      });
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({ question: "Apple means?", questionType: "MULTIPLE_CHOICE", answerConfig: { options: ["fruit", "animal"] }, correctAnswer: "fruit", order: 1 });

    const list = await request(app).get(`/api/exercises/${exercise.body.id}/questions`)
      .set("Authorization", `Bearer ${owner.token}`);
    expect(list.status).toBe(200);
    expect(list.body).toHaveLength(1);
    expect(list.body[0]).toMatchObject({ question: "Apple means?", order: 1 });
  });

  it("rejects an invalid question", async () => {
    const { lessonId } = await createLesson(owner.token);
    const exercise = await createExercise(owner.token, lessonId);
    const response = await request(app).post(`/api/exercises/${exercise.body.id}/questions`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ question: "", questionType: "MULTIPLE_CHOICE", answerConfig: { options: ["one"] }, correctAnswer: "missing", order: -1 });
    expect(response.status).toBe(400);
    expect(response.body.message).toBe("Validation failed");
  });

  it("denies students modification and filters draft exercises from their lesson", async () => {
    const student = await createUser("exercise-student");
    const { courseId, moduleId, lessonId } = await createLesson(owner.token);
    await publishLesson(owner.token, courseId, moduleId, lessonId);
    const enrolled = await request(app).post(`/api/courses/${courseId}/enroll`)
      .set("Authorization", `Bearer ${student.token}`);
    expect(enrolled.status).toBe(201);

    const exercise = await createExercise(owner.token, lessonId);
    const hidden = await request(app).get(`/api/lessons/${lessonId}/exercises`)
      .set("Authorization", `Bearer ${student.token}`);
    expect(hidden.status).toBe(200);
    expect(hidden.body).toHaveLength(0);

    const published = await request(app).post(`/api/exercises/${exercise.body.id}/publish`)
      .set("Authorization", `Bearer ${owner.token}`);
    expect(published.status).toBe(200);
    const visible = await request(app).get(`/api/lessons/${lessonId}/exercises`)
      .set("Authorization", `Bearer ${student.token}`);
    expect(visible.body).toHaveLength(1);

    const question = await request(app).post(`/api/exercises/${exercise.body.id}/questions`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({
        question: "Apple means?",
        questionType: "MULTIPLE_CHOICE",
        answerConfig: { options: ["fruit", "animal"], correctAnswer: "fruit" },
        correctAnswer: "fruit",
        order: 1,
      });
    expect(question.status).toBe(201);
    const learnerQuestions = await request(app).get(`/api/lessons/${lessonId}/exercises/${exercise.body.id}/questions`)
      .set("Authorization", `Bearer ${student.token}`);
    expect(learnerQuestions.status).toBe(200);
    expect(learnerQuestions.body[0]).not.toHaveProperty("correctAnswer");
    expect(learnerQuestions.body[0].answerConfig).not.toHaveProperty("correctAnswer");

    const denied = await request(app).patch(`/api/exercises/${exercise.body.id}`)
      .set("Authorization", `Bearer ${student.token}`).send({ title: "Student edit" });
    expect(denied.status).toBe(403);
  });

  it("lets reviewers inspect questions without exposing answer keys", async () => {
    const reviewer = await createUser("exercise-reviewer");
    const { courseId, lessonId } = await createLesson(owner.token);
    const membership = await request(app).post(`/api/courses/${courseId}/members`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ userId: reviewer.id, role: "REVIEWER" });
    expect(membership.status).toBe(201);

    const exercise = await createExercise(owner.token, lessonId, {
      data: { options: ["fruit", "animal"] },
    });
    expect(exercise.status).toBe(201);
    const question = await request(app).post(`/api/exercises/${exercise.body.id}/questions`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({
        question: "Apple means?",
        questionType: "MULTIPLE_CHOICE",
        answerConfig: { options: ["fruit", "animal"], correctAnswer: "fruit" },
        correctAnswer: "fruit",
        order: 1,
      });
    expect(question.status).toBe(201);

    const questions = await request(app)
      .get(`/api/lessons/${lessonId}/exercises/${exercise.body.id}/questions`)
      .set("Authorization", `Bearer ${reviewer.token}`);
    expect(questions.status).toBe(200);
    expect(questions.body[0]).not.toHaveProperty("correctAnswer");
    expect(questions.body[0].answerConfig).toMatchObject({ options: ["fruit", "animal"] });
    expect(questions.body[0].answerConfig).not.toHaveProperty("correctAnswer");

    const exercises = await request(app).get(`/api/lessons/${lessonId}/exercises`)
      .set("Authorization", `Bearer ${reviewer.token}`);
    expect(exercises.status).toBe(200);
    expect(exercises.body[0].data).toMatchObject({ options: ["fruit", "animal"] });
    expect(exercises.body[0].data).not.toHaveProperty("correctAnswer");
  });

  it("allows only one concurrent submission to complete an attempt", async () => {
    const student = await createUser("exercise-concurrent-student");
    const { courseId, moduleId, lessonId } = await createLesson(owner.token);
    await publishLesson(owner.token, courseId, moduleId, lessonId);
    const enrollment = await request(app).post(`/api/courses/${courseId}/enroll`)
      .set("Authorization", `Bearer ${student.token}`);
    expect(enrollment.status).toBe(201);

    const exercise = await createExercise(owner.token, lessonId);
    const question = await request(app).post(`/api/exercises/${exercise.body.id}/questions`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({
        question: "Apple means?",
        questionType: "MULTIPLE_CHOICE",
        answerConfig: { options: ["fruit", "animal"] },
        correctAnswer: "fruit",
        order: 1,
      });
    expect(question.status).toBe(201);
    const publishedExercise = await request(app).post(`/api/exercises/${exercise.body.id}/publish`)
      .set("Authorization", `Bearer ${owner.token}`);
    expect(publishedExercise.status).toBe(200);
    const attempt = await request(app).post(`/api/lessons/${lessonId}/exercises/${exercise.body.id}/attempts`)
      .set("Authorization", `Bearer ${student.token}`);
    expect(attempt.status).toBe(201);

    const payload = { answers: [{ questionId: question.body.id, answer: "fruit" }] };
    const responses = await Promise.all([
      request(app).post(`/api/exercise-attempts/${attempt.body.id}/submit`)
        .set("Authorization", `Bearer ${student.token}`).send(payload),
      request(app).post(`/api/exercise-attempts/${attempt.body.id}/submit`)
        .set("Authorization", `Bearer ${student.token}`).send(payload),
    ]);

    expect(responses.map((response) => response.status).sort()).toEqual([200, 409]);
    const successfulResponse = responses.find((response) => response.status === 200)!;
    expect(successfulResponse.body.answers[0].answer).toBe("fruit");
    const answers = await db.orm.public.ExerciseAttemptAnswer.where({ attemptId: attempt.body.id }).all();
    expect(answers).toHaveLength(1);
  });

  it("denies an unrelated learner access to a private lesson's exercises", async () => {
    const student = await createUser("private-exercise-student");
    const { courseId, moduleId, lessonId } = await createLesson(owner.token);
    await publishLesson(owner.token, courseId, moduleId, lessonId);
    const configured = await request(app).patch(`/api/courses/${courseId}/access`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ visibility: "PRIVATE", type: "PRIVATE" });
    expect(configured.status).toBe(200);
    const exercise = await createExercise(owner.token, lessonId);
    expect(exercise.status).toBe(201);
    const published = await request(app).post(`/api/exercises/${exercise.body.id}/publish`)
      .set("Authorization", `Bearer ${owner.token}`);
    expect(published.status).toBe(200);

    const denied = await request(app).get(`/api/lessons/${lessonId}/exercises`)
      .set("Authorization", `Bearer ${student.token}`);
    expect(denied.status).toBe(403);
  });
});
