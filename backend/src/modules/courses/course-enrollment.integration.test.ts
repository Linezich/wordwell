import "dotenv/config";
import { randomUUID } from "node:crypto";
import { Temporal } from "@js-temporal/polyfill";
import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import app from "../../app.ts";
import { db } from "../../prisma/db.ts";
import { seed } from "../../prisma/seed.ts";
import { assignRole } from "../../tests/helpers/assign-test-role.ts";
import { cleanupDatabase } from "../../tests/helpers/cleanup.ts";

describe("Course enrollment and lesson progress", () => {
  const password = "password123";
  let owner: { id: string; token: string };
  let student: { id: string; token: string };

  async function createUser(prefix: string, role: "EDITOR" | "STUDENT") {
    const unique = randomUUID().replaceAll("-", "");
    const credentials = {
      email: `${prefix}-${unique}@test.com`,
      username: `${prefix.replace(/[^a-zA-Z0-9_]/g, "_").slice(0, 12)}_${unique.slice(0, 12)}`,
      password,
    };
    const registered = await request(app).post("/api/auth/register").send(credentials);
    expect(registered.status).toBe(201);
    const id = registered.body.user.id as string;
    if (role !== "STUDENT") await assignRole(id, role);
    const loggedIn = await request(app).post("/api/auth/login").send({ email: credentials.email, password });
    expect(loggedIn.status).toBe(200);
    return { id, token: loggedIn.body.accessToken as string };
  }

  async function createPublishedCourse() {
    const created = await request(app).post("/api/courses")
      .set("Authorization", `Bearer ${owner.token}`).send({ title: "Published access course" });
    expect(created.status).toBe(201);
    const published = await request(app).post(`/api/courses/${created.body.id}/publish`)
      .set("Authorization", `Bearer ${owner.token}`);
    expect(published.status).toBe(200);
    return created.body.id as string;
  }

  async function createPremiumCourseWithPublishedLesson() {
    const courseId = await createPublishedCourse();
    const plan = await db.orm.public.Plan.where({ code: "PRO_MONTHLY" }).first();
    expect(plan).not.toBeNull();
    const configured = await request(app).patch(`/api/courses/${courseId}/access`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ visibility: "PUBLIC", type: "PREMIUM", planId: plan!.id });
    expect(configured.status).toBe(200);

    await db.orm.public.Subscription.create({
      userId: student.id,
      planId: plan!.id,
      status: "ACTIVE",
      startsAt: Temporal.Now.instant().subtract({ minutes: 1 }),
      expiresAt: Temporal.Now.instant().add({ hours: 1 }),
    });
    const enrollment = await request(app).post(`/api/courses/${courseId}/enroll`)
      .set("Authorization", `Bearer ${student.token}`);
    expect(enrollment.status).toBe(201);

    const module = await request(app).post(`/api/courses/${courseId}/modules`)
      .set("Authorization", `Bearer ${owner.token}`).send({ title: "Premium module", order: 1 });
    const lesson = await request(app).post(`/api/course-modules/${module.body.id}/lessons`)
      .set("Authorization", `Bearer ${owner.token}`).send({ title: "Premium lesson", order: 1 });
    const publishedModule = await request(app).post(`/api/course-modules/${module.body.id}/publish`)
      .set("Authorization", `Bearer ${owner.token}`);
    const publishedLesson = await request(app).post(`/api/lessons/${lesson.body.id}/publish`)
      .set("Authorization", `Bearer ${owner.token}`);
    expect(module.status).toBe(201);
    expect(lesson.status).toBe(201);
    expect(publishedModule.status).toBe(200);
    expect(publishedLesson.status).toBe(200);

    return { courseId, lessonId: lesson.body.id as string, planId: plan!.id };
  }

  beforeEach(async () => {
    await cleanupDatabase();
    await seed();
    owner = await createUser("access-owner", "EDITOR");
    student = await createUser("access-student", "STUDENT");
  });

  it("enrolls a student in a free course and returns it in My Courses", async () => {
    const courseId = await createPublishedCourse();
    const enrolled = await request(app).post(`/api/courses/${courseId}/enroll`)
      .set("Authorization", `Bearer ${student.token}`);
    expect(enrolled.status).toBe(201);
    expect(enrolled.body).toMatchObject({ userId: student.id, courseId, status: "ACTIVE" });

    const courses = await request(app).get("/api/users/me/courses")
      .set("Authorization", `Bearer ${student.token}`);
    expect(courses.status).toBe(200);
    expect(courses.body).toEqual(expect.arrayContaining([
      expect.objectContaining({ courseId, course: expect.objectContaining({ id: courseId }) }),
    ]));
  });

  it("requires the configured active plan for premium enrollment", async () => {
    const courseId = await createPublishedCourse();
    const plan = await db.orm.public.Plan.where({ code: "PRO_MONTHLY" }).first();
    expect(plan).not.toBeNull();
    const configured = await request(app).patch(`/api/courses/${courseId}/access`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ visibility: "PUBLIC", type: "PREMIUM", planId: plan!.id });
    expect(configured.status).toBe(200);

    const denied = await request(app).post(`/api/courses/${courseId}/enroll`)
      .set("Authorization", `Bearer ${student.token}`);
    expect(denied.status).toBe(403);

    await db.orm.public.Subscription.create({
      userId: student.id,
      planId: plan!.id,
      status: "ACTIVE",
      startsAt: Temporal.Now.instant(),
    });
    const allowed = await request(app).post(`/api/courses/${courseId}/enroll`)
      .set("Authorization", `Bearer ${student.token}`);
    expect(allowed.status).toBe(201);
  });

  it("allows premium content with an active subscription", async () => {
    const { lessonId } = await createPremiumCourseWithPublishedLesson();
    const response = await request(app).get(`/api/lessons/${lessonId}`)
      .set("Authorization", `Bearer ${student.token}`);
    expect(response.status).toBe(200);
  });

  it("blocks premium content after expiry and restores access after renewal", async () => {
    const { lessonId, planId } = await createPremiumCourseWithPublishedLesson();
    await db.orm.public.Subscription.where({ userId: student.id, planId }).update({
      expiresAt: Temporal.Now.instant().subtract({ seconds: 1 }),
    });

    const expired = await request(app).get(`/api/lessons/${lessonId}`)
      .set("Authorization", `Bearer ${student.token}`);
    expect(expired.status).toBe(403);

    await db.orm.public.Subscription.where({ userId: student.id, planId }).update({
      expiresAt: Temporal.Now.instant().add({ hours: 1 }),
    });
    const renewed = await request(app).get(`/api/lessons/${lessonId}`)
      .set("Authorization", `Bearer ${student.token}`);
    expect(renewed.status).toBe(200);
  });

  it("stores and returns progress only for the authenticated learner", async () => {
    const courseId = await createPublishedCourse();
    const enrolled = await request(app).post(`/api/courses/${courseId}/enroll`)
      .set("Authorization", `Bearer ${student.token}`);
    expect(enrolled.status).toBe(201);

    const module = await request(app).post(`/api/courses/${courseId}/modules`)
      .set("Authorization", `Bearer ${owner.token}`).send({ title: "Progress module", order: 1 });
    expect(module.status).toBe(201);
    const lesson = await request(app).post(`/api/course-modules/${module.body.id}/lessons`)
      .set("Authorization", `Bearer ${owner.token}`).send({ title: "Progress lesson", order: 1 });
    expect(lesson.status).toBe(201);

    const publishedModule = await request(app).post(`/api/course-modules/${module.body.id}/publish`)
      .set("Authorization", `Bearer ${owner.token}`);
    expect(publishedModule.status).toBe(200);
    const publishedLesson = await request(app).post(`/api/lessons/${lesson.body.id}/publish`)
      .set("Authorization", `Bearer ${owner.token}`);
    expect(publishedLesson.status).toBe(200);

    const updated = await request(app).put(`/api/lessons/${lesson.body.id}/progress`)
      .set("Authorization", `Bearer ${student.token}`).send({ progress: 100 });
    expect(updated.status).toBe(200);
    expect(updated.body).toMatchObject({ userId: student.id, lessonId: lesson.body.id, progress: 100, completed: true });
    expect(updated.body.completedAt).toBeTruthy();

    const read = await request(app).get(`/api/lessons/${lesson.body.id}/progress`)
      .set("Authorization", `Bearer ${student.token}`);
    expect(read.status).toBe(200);
    expect(read.body.id).toBe(updated.body.id);

    const all = await request(app).get("/api/users/me/lesson-progress")
      .set("Authorization", `Bearer ${student.token}`);
    expect(all.status).toBe(200);
    expect(all.body).toEqual(expect.arrayContaining([expect.objectContaining({ id: updated.body.id })]));
  });

  it("does not let a learner update progress without course enrollment", async () => {
    const courseId = await createPublishedCourse();
    const module = await request(app).post(`/api/courses/${courseId}/modules`)
      .set("Authorization", `Bearer ${owner.token}`).send({ title: "Private progress module", order: 1 });
    const lesson = await request(app).post(`/api/course-modules/${module.body.id}/lessons`)
      .set("Authorization", `Bearer ${owner.token}`).send({ title: "Private progress lesson", order: 1 });
    const result = await request(app).put(`/api/lessons/${lesson.body.id}/progress`)
      .set("Authorization", `Bearer ${student.token}`).send({ progress: 25 });
    expect(result.status).toBe(403);
  });
});
