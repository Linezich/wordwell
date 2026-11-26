import { Temporal } from "@js-temporal/polyfill";
import { AppError } from "../../errors/app-error.ts";
import { userHasPermission } from "../../middleware/require-permission.ts";
import { db } from "../../prisma/db.ts";

type MembershipRole = "OWNER" | "EDITOR" | "REVIEWER";
export type TransactionClient = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** Serialize a course mutation with membership, access-rule, and ownership changes. */
export async function lockCourseForMutation(tx: TransactionClient, courseId: string) {
  for (;;) {
    const course = await tx.orm.public.Course.where({ id: courseId }).first();
    if (!course) throw new AppError(404, "Course not found");
    // A conditional no-op update obtains a Postgres row lock without changing
    // the course or overwriting a value that another transaction just changed.
    const locked = await tx.orm.public.Course
      .where({ id: courseId, visibility: course.visibility })
      .update({ visibility: course.visibility });
    if (locked) return course;
  }
}

async function activeRoleNames(tx: TransactionClient, userId: string): Promise<string[]> {
  await lockActiveUser(tx, userId);
  const assignments = await tx.orm.public.UserRole.where({ userId }).all();
  const roles = await Promise.all(assignments.map((assignment) =>
    tx.orm.public.Role.where({ id: assignment.roleId }).first()
  ));
  return roles.flatMap((role) => role ? [role.name] : []);
}

export async function lockActiveUser(tx: TransactionClient, userId: string): Promise<void> {
  const user = await tx.orm.public.User.where({ id: userId }).select("status").first();
  if (user?.status !== "ACTIVE") throw new AppError(401, "Authentication required");
  const locked = await tx.orm.public.User.where({ id: userId, status: "ACTIVE" }).update({ status: "ACTIVE" });
  if (!locked) throw new AppError(401, "Authentication required");
}

export async function assertCourseMutationAccess(
  tx: TransactionClient,
  courseId: string,
  userId: string,
  allowedRoles: MembershipRole[],
  deniedMessage = "You do not own this course",
): Promise<void> {
  await lockCourseForMutation(tx, courseId);
  const roles = await activeRoleNames(tx, userId);
  if (roles.includes("ADMIN") || roles.includes("SUPER_ADMIN")) return;
  const membership = await tx.orm.public.CourseMember.where({ courseId, userId }).first();
  if (!membership || !allowedRoles.includes(membership.role as MembershipRole)) {
    throw new AppError(403, deniedMessage);
  }
}

export async function assertCoursePermissionMutationAccess(
  tx: TransactionClient,
  courseId: string,
  userId: string,
  permissionName: string,
  editableRoles: MembershipRole[] | null,
): Promise<void> {
  await lockCourseForMutation(tx, courseId);
  const roles = await activeRoleNames(tx, userId);
  if (roles.includes("ADMIN") || roles.includes("SUPER_ADMIN")) return;
  const membership = await tx.orm.public.CourseMember.where({ courseId, userId }).first();
  if (membership?.role === "OWNER") return;
  if (editableRoles && (!membership || !editableRoles.includes(membership.role as MembershipRole))) {
    throw new AppError(403, "You do not own this course");
  }
  const permissions = await tx.orm.public.Permission.where({ name: permissionName }).first();
  if (!permissions) throw new AppError(500, `Permission "${permissionName}" is not configured`);
  const assignments = await tx.orm.public.UserRole.where({ userId }).all();
  for (const assignment of assignments) {
    if (await tx.orm.public.RolePermission.where({ roleId: assignment.roleId, permissionId: permissions.id }).first()) return;
  }
  throw new AppError(403, `You do not have permission to use ${permissionName}`);
}

export async function assertCoursePublishMutationAccess(
  tx: TransactionClient,
  courseId: string,
  userId: string,
): Promise<void> {
  return assertCoursePermissionMutationAccess(tx, courseId, userId, "course.publish", null);
}

export async function getCourseOrThrow(courseId: string) {
  const course = await db.orm.public.Course.where({ id: courseId }).first();
  if (!course) throw new AppError(404, "Course not found");
  return course;
}

async function hasPlatformAdminRole(userId: string): Promise<boolean> {
  const assignments = await db.orm.public.UserRole.where({ userId }).all();
  for (const assignment of assignments) {
    const role = await db.orm.public.Role.where({ id: assignment.roleId }).first();
    if (role?.name === "ADMIN" || role?.name === "SUPER_ADMIN") return true;
  }
  return false;
}

async function getMembership(courseId: string, userId: string) {
  return db.orm.public.CourseMember.where({ courseId, userId }).first();
}

export async function hasRequiredSubscription(userId: string, planId: string): Promise<boolean> {
  const subscriptions = await db.orm.public.Subscription.where({ userId, planId, status: "ACTIVE" }).all();
  const now = Temporal.Now.instant();
  const plan = await db.orm.public.Plan.where({ id: planId }).first();
  if (plan?.status !== "ACTIVE") return false;

  return subscriptions.some((subscription) =>
    Temporal.Instant.compare(subscription.startsAt, now) <= 0 &&
    (!subscription.expiresAt || Temporal.Instant.compare(subscription.expiresAt, now) > 0)
  );
}

export async function canViewCourse(courseId: string, userId: string): Promise<boolean> {
  if (await hasPlatformAdminRole(userId)) return true;
  return (await getMembership(courseId, userId)) !== null;
}

export async function canAccessCourseContent(courseId: string, userId: string): Promise<boolean> {
  if (await canViewCourse(courseId, userId)) return true;
  const course = await db.orm.public.Course.where({ id: courseId }).first();
  if (!course || course.status !== "PUBLISHED") return false;
  const enrollment = await db.orm.public.Enrollment.where({ courseId, userId, status: "ACTIVE" }).first();
  if (!enrollment) return false;

  const accessRule = await db.orm.public.CourseAccessRule.where({ courseId }).first();
  if (!accessRule) return false;
  if (accessRule.type === "FREE") return true;
  if (accessRule.type === "PREMIUM") {
    return Boolean(accessRule.planId && await hasRequiredSubscription(userId, accessRule.planId));
  }
  return false;
}

export async function canEditCourse(courseId: string, userId: string): Promise<boolean> {
  if (await hasPlatformAdminRole(userId)) return true;
  const membership = await getMembership(courseId, userId);
  return membership?.role === "OWNER" || membership?.role === "EDITOR";
}

export async function canManageMembers(courseId: string, userId: string): Promise<boolean> {
  if (await hasPlatformAdminRole(userId)) return true;
  const membership = await getMembership(courseId, userId);
  return membership?.role === "OWNER";
}

export async function canPublishCourse(courseId: string, userId: string): Promise<boolean> {
  if (await hasPlatformAdminRole(userId)) return true;
  const membership = await getMembership(courseId, userId);
  if (membership?.role === "OWNER") return true;
  return userHasPermission(userId, "course.publish");
}

export async function assertCanViewCourse(courseId: string, userId: string): Promise<void> {
  await getCourseOrThrow(courseId);
  if (!(await canAccessCourseContent(courseId, userId))) {
    throw new AppError(403, "You do not have access to this course");
  }
}

export async function getLessonForViewer(lessonId: string, userId: string) {
  const lesson = await db.orm.public.Lesson.where({ id: lessonId }).first();
  if (!lesson) throw new AppError(404, "Lesson not found");
  const module = await db.orm.public.CourseModule.where({ id: lesson.moduleId }).first();
  if (!module) throw new AppError(404, "Course module not found");
  await assertCanViewCourse(module.courseId, userId);

  if (
    !(await canViewCourse(module.courseId, userId)) &&
    (module.status !== "PUBLISHED" || lesson.status !== "PUBLISHED")
  ) {
    // Do not reveal draft identifiers to non-staff course learners.
    throw new AppError(404, "Lesson not found");
  }

  return { lesson, module };
}

export async function assertCanEditCourse(courseId: string, userId: string): Promise<void> {
  await getCourseOrThrow(courseId);
  if (!(await canEditCourse(courseId, userId))) {
    throw new AppError(403, "You do not own this course");
  }
}

export async function assertCanManageMembers(courseId: string, userId: string): Promise<void> {
  await getCourseOrThrow(courseId);
  if (!(await canManageMembers(courseId, userId))) {
    throw new AppError(403, "Only the course owner can manage members");
  }
}

export async function assertCanPublishCourse(courseId: string, userId: string): Promise<void> {
  await getCourseOrThrow(courseId);
  if (!(await canPublishCourse(courseId, userId))) {
    throw new AppError(403, "You do not have permission to publish this course");
  }
}

export async function assertCourseRole(courseId: string, userId: string, allowedRoles: MembershipRole[]): Promise<void> {
  await getCourseOrThrow(courseId);
  if (await hasPlatformAdminRole(userId)) return;
  const membership = await getMembership(courseId, userId);
  if (!membership || !allowedRoles.includes(membership.role as MembershipRole)) {
    throw new AppError(403, "You do not have access to this course");
  }
}
