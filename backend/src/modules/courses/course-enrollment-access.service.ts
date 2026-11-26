import { Temporal } from "@js-temporal/polyfill";
import { AppError } from "../../errors/app-error.ts";
import { db } from "../../prisma/db.ts";
import { assertCourseMutationAccess, canViewCourse, getCourseOrThrow, hasRequiredSubscription, lockActiveUser, lockCourseForMutation } from "./course-access.service.ts";
import type { TransactionClient } from "./course-access.service.ts";
import { getLessonForViewer } from "./course-access.service.ts";
  
export type CourseVisibility = "PUBLIC" | "PRIVATE" | "UNLISTED";
export type CourseAccessType = "FREE" | "PREMIUM" | "INVITE_ONLY" | "PRIVATE";

export async function canViewCourseCatalog(courseId: string, userId: string): Promise<boolean> {
  const course = await db.orm.public.Course.where({ id: courseId }).first();
  if (!course) return false;
  if (await canViewCourse(courseId, userId)) return true;
  return course.status === "PUBLISHED" && course.visibility === "PUBLIC";
}

export async function canViewCourseById(courseId: string, userId: string): Promise<boolean> {
  const course = await db.orm.public.Course.where({ id: courseId }).first();
  if (!course) return false;
  if (await canViewCourse(courseId, userId)) return true;
  if (course.status !== "PUBLISHED") return false;
  if (course.visibility !== "PRIVATE") return true;
  return (await db.orm.public.Enrollment.where({ courseId, userId, status: "ACTIVE" }).first()) !== null;
}

async function getRule(courseId: string) {
  const rule = await db.orm.public.CourseAccessRule.where({ courseId }).first();
  if (!rule) throw new AppError(404, "Course access rule not found");
  return rule;
}

export async function requiresSubscription(courseId: string): Promise<boolean> {
  return (await getRule(courseId)).type === "PREMIUM";
}

export async function canEnroll(userId: string, courseId: string): Promise<boolean> {
  const course = await db.orm.public.Course.where({ id: courseId }).first();
  if (!course || course.status !== "PUBLISHED") return false;
  if (await canViewCourse(courseId, userId)) return true;
  if (course.visibility === "PRIVATE") return false;

  const rule = await db.orm.public.CourseAccessRule.where({ courseId }).first();
  if (!rule) return false;
  if (rule.type === "FREE") return true;
  if (rule.type === "PREMIUM") return Boolean(rule.planId && await hasRequiredSubscription(userId, rule.planId));
  // Invitation records are not part of this phase. Private/invite-only enrollment is
  // therefore limited to existing course staff until invitations are implemented.
  return false;
}

async function canEnrollInTransaction(tx: TransactionClient, userId: string, courseId: string): Promise<boolean> {
  const course = await tx.orm.public.Course.where({ id: courseId }).first();
  if (!course || course.status !== "PUBLISHED") return false;

  const membership = await tx.orm.public.CourseMember.where({ courseId, userId }).first();
  if (membership) return true;

  const assignments = await tx.orm.public.UserRole.where({ userId }).all();
  for (const assignment of assignments) {
    const role = await tx.orm.public.Role.where({ id: assignment.roleId }).first();
    if (role?.name === "ADMIN" || role?.name === "SUPER_ADMIN") return true;
  }

  if (course.visibility === "PRIVATE") return false;
  const rule = await tx.orm.public.CourseAccessRule.where({ courseId }).first();
  if (!rule) return false;
  if (rule.type === "FREE") return true;
  if (rule.type !== "PREMIUM" || !rule.planId) return false;

  const plan = await tx.orm.public.Plan.where({ id: rule.planId, status: "ACTIVE" }).first();
  if (!plan) return false;
  const now = Temporal.Now.instant();
  const subscriptions = await tx.orm.public.Subscription
    .where({ userId, planId: rule.planId, status: "ACTIVE" })
    .all();
  return subscriptions.some((subscription) =>
    Temporal.Instant.compare(subscription.startsAt, now) <= 0 &&
    (!subscription.expiresAt || Temporal.Instant.compare(subscription.expiresAt, now) > 0)
  );
}

export async function assertCanEnroll(userId: string, courseId: string): Promise<void> {
  await getCourseOrThrow(courseId);
  const course = await db.orm.public.Course.where({ id: courseId }).first();
  if (course?.status !== "PUBLISHED") throw new AppError(403, "Course is not published");
  if (!(await canEnroll(userId, courseId))) {
    throw new AppError(403, "You do not meet the access requirements for this course");
  }
}

export async function enrollInCourse(userId: string, courseId: string) {
  return db.transaction(async (tx) => {
    await lockCourseForMutation(tx, courseId);
    await lockActiveUser(tx, userId);
    if (!(await canEnrollInTransaction(tx, userId, courseId))) {
      throw new AppError(403, "You do not meet the access requirements for this course");
    }
    const existing = await tx.orm.public.Enrollment.where({ userId, courseId }).first();
    if (existing) {
      if (existing.status !== "ACTIVE") return tx.orm.public.Enrollment.where({ id: existing.id }).update({ status: "ACTIVE" });
      return existing;
    }
    return tx.orm.public.Enrollment.create({ userId, courseId, status: "ACTIVE" });
  });
}

export async function getMyCourses(userId: string) {
  return db.orm.public.Enrollment
    .where({ userId, status: "ACTIVE" })
    .include("course")
    .all();
}

export async function getCourseAccessConfiguration(courseId: string) {
  const course = await getCourseOrThrow(courseId);
  const rule = await db.orm.public.CourseAccessRule.where({ courseId }).first();
  return { courseId, visibility: course.visibility, accessRule: rule };
}

export async function updateCourseAccessConfiguration(
  courseId: string,
  userId: string,
  data: { visibility: CourseVisibility; type: CourseAccessType; planId?: string },
) {
  if (data.type === "PREMIUM" && !data.planId) throw new AppError(400, "A plan is required for premium courses");
  if (data.type !== "PREMIUM" && data.planId) throw new AppError(400, "A plan can only be set for premium courses");

  return db.transaction(async (tx) => {
    await assertCourseMutationAccess(tx, courseId, userId, ["OWNER"], "Only the course owner can manage members");
    if (data.planId && !(await tx.orm.public.Plan.where({ id: data.planId }).first())) throw new AppError(404, "Plan not found");
    await tx.orm.public.Course.where({ id: courseId }).update({ visibility: data.visibility });
    const existing = await tx.orm.public.CourseAccessRule.where({ courseId }).first();
    if (existing) return tx.orm.public.CourseAccessRule.where({ id: existing.id }).update({ type: data.type, planId: data.planId ?? null });
    return tx.orm.public.CourseAccessRule.create({ courseId, type: data.type, planId: data.planId });
  });
}

export async function getLessonProgress(userId: string, lessonId: string) {
  await getLessonForViewer(lessonId, userId);
  return db.orm.public.LessonProgress.where({ userId, lessonId }).first();
}

export async function updateLessonProgress(userId: string, lessonId: string, progress: number) {
  await getLessonForViewer(lessonId, userId);
  const completed = progress === 100;
  const completedAt = completed ? Temporal.Now.instant() : null;
  return db.orm.public.LessonProgress.upsert({
    create: { userId, lessonId, progress, completed, completedAt },
    update: { progress, completed, completedAt },
    conflictOn: { userId, lessonId },
  });
}

export async function getMyLessonProgress(userId: string) {
  return db.orm.public.LessonProgress.where({ userId }).all();
}
