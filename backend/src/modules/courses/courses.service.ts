import { AppError } from "../../errors/app-error.ts";
import { db } from "../../prisma/db.ts";
import { assertCourseMutationAccess, assertCoursePublishMutationAccess, lockActiveUser } from "./course-access.service.ts";
import { canViewCourseById } from "./course-enrollment-access.service.ts";

type CourseInput = {
  title: string;
  description?: string;
  level?: string;
  createdById: string;
};

export async function createCourse(data: CourseInput) {
  return db.transaction(async (tx) => {
    await lockActiveUser(tx, data.createdById);
    const course = await tx.orm.public.Course.create({
      title: data.title,
      description: data.description,
      level: data.level,
      createdById: data.createdById,
      status: "DRAFT",
    });
    await tx.orm.public.CourseMember.create({
      courseId: course.id,
      userId: data.createdById,
      role: "OWNER",
    });
    await tx.orm.public.CourseAccessRule.create({ courseId: course.id, type: "FREE" });
    return course;
  });
}

export async function getCourses(userId: string) {
  const [courses, memberships, assignments] = await Promise.all([
    db.orm.public.Course.all(),
    db.orm.public.CourseMember.where({ userId }).all(),
    db.orm.public.UserRole.where({ userId }).all(),
  ]);
  const memberCourseIds = new Set(memberships.map((membership) => membership.courseId));
  const roleIds = assignments.map((assignment) => assignment.roleId);
  const roles = await Promise.all(roleIds.map((roleId) => db.orm.public.Role.where({ id: roleId }).first()));
  const isPlatformAdmin = roles.some((role) => role?.name === "ADMIN" || role?.name === "SUPER_ADMIN");
  if (isPlatformAdmin) return courses;
  return courses.filter((course) =>
    memberCourseIds.has(course.id) ||
    (course.status === "PUBLISHED" && course.visibility === "PUBLIC")
  );
}

export async function getCourseById(id: string, userId: string) {
  const course = await db.orm.public.Course.where({ id }).first();
  if (!course) throw new AppError(404, "Course not found");
  if (!(await canViewCourseById(id, userId))) throw new AppError(403, "You do not have access to this course");
  return course;
}

export async function updateCourse(id: string, data: { title?: string; description?: string; level?: string }, userId: string) {
  return db.transaction(async (tx) => {
    await assertCourseMutationAccess(tx, id, userId, ["OWNER", "EDITOR"]);
    return tx.orm.public.Course.where({ id }).update(data);
  });
}

export async function publishCourse(id: string, userId: string) {
  return db.transaction(async (tx) => {
    await assertCoursePublishMutationAccess(tx, id, userId);
    const course = await tx.orm.public.Course.where({ id }).first();
    if (!course) throw new AppError(404, "Course not found");
    if (course.status !== "DRAFT") throw new AppError(400, "Only draft courses can be published");
    return tx.orm.public.Course.where({ id }).update({ status: "PUBLISHED" });
  });
}
