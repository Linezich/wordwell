import { AppError } from "../../errors/app-error.ts";
import { db } from "../../prisma/db.ts";
import { assertCanManageMembers, assertCanViewCourse, assertCourseMutationAccess, lockActiveUser, lockCourseForMutation } from "./course-access.service.ts";

export type CourseMemberRole = "EDITOR" | "REVIEWER";
export type CourseRequestStatus = "APPROVED" | "REJECTED";

export async function listCourseMembers(courseId: string, userId: string) {
  await assertCanViewCourse(courseId, userId);
  return db.orm.public.CourseMember.where({ courseId }).all();
}

export async function addCourseMember(courseId: string, userId: string, memberUserId: string, role: CourseMemberRole) {
  return db.transaction(async (tx) => {
    await assertCourseMutationAccess(tx, courseId, userId, ["OWNER"], "Only the course owner can manage members");
    await lockActiveUser(tx, memberUserId);
    const existing = await tx.orm.public.CourseMember.where({ courseId, userId: memberUserId }).first();
    if (existing) throw new AppError(409, "User is already a course member");
    return tx.orm.public.CourseMember.create({ courseId, userId: memberUserId, role });
  });
}

export async function removeCourseMember(courseId: string, userId: string, memberUserId: string) {
  return db.transaction(async (tx) => {
    await assertCourseMutationAccess(tx, courseId, userId, ["OWNER"], "Only the course owner can manage members");
    const member = await tx.orm.public.CourseMember.where({ courseId, userId: memberUserId }).first();
    if (!member) throw new AppError(404, "Course member not found");
    if (member.role === "OWNER") throw new AppError(400, "Transfer course ownership before removing the owner");
    await tx.orm.public.CourseMember.where({ id: member.id }).delete();
    return { success: true };
  });
}

export async function transferCourseOwnership(courseId: string, userId: string, newOwnerId: string) {
  return db.transaction(async (tx) => {
    await assertCourseMutationAccess(tx, courseId, userId, ["OWNER"], "Only the course owner can manage members");
    const target = await tx.orm.public.CourseMember.where({ courseId, userId: newOwnerId }).first();
    if (!target) throw new AppError(404, "New owner must already be a course member");
    const owners = await tx.orm.public.CourseMember.where({ courseId, role: "OWNER" }).all();
    for (const owner of owners) {
      if (owner.userId !== newOwnerId) {
        await tx.orm.public.CourseMember.where({ id: owner.id }).update({ role: "EDITOR" });
      }
    }
    return tx.orm.public.CourseMember.where({ id: target.id }).update({ role: "OWNER" });
  });
}

export async function createCourseRequest(courseId: string, requestedById: string, requestedRole: CourseMemberRole) {
  return db.transaction(async (tx) => {
    await lockCourseForMutation(tx, courseId);
    await lockActiveUser(tx, requestedById);
    const membership = await tx.orm.public.CourseMember.where({ courseId, userId: requestedById }).first();
    if (membership) throw new AppError(409, "You are already a course member");
    const pending = await tx.orm.public.CourseRequest
      .where({ courseId, requestedById, status: "PENDING" })
      .first();
    if (pending) throw new AppError(409, "A pending course request already exists");
    return tx.orm.public.CourseRequest.create({ courseId, requestedById, requestedRole, status: "PENDING" });
  });
}

export async function listCourseRequests(courseId: string, userId: string) {
  await assertCanManageMembers(courseId, userId);
  return db.orm.public.CourseRequest.where({ courseId }).all();
}

export async function decideCourseRequest(id: string, userId: string, status: CourseRequestStatus) {
  const request = await db.orm.public.CourseRequest.where({ id }).first();
  if (!request) throw new AppError(404, "Course request not found");

  return db.transaction(async (tx) => {
    await assertCourseMutationAccess(tx, request.courseId, userId, ["OWNER"], "Only the course owner can manage members");
    const currentRequest = await tx.orm.public.CourseRequest.where({ id }).first();
    if (!currentRequest) throw new AppError(404, "Course request not found");
    if (currentRequest.status !== "PENDING") throw new AppError(409, "Course request has already been decided");
    if (status === "APPROVED") {
      await lockActiveUser(tx, currentRequest.requestedById);
      const existingMember = await tx.orm.public.CourseMember
        .where({ courseId: currentRequest.courseId, userId: currentRequest.requestedById })
        .first();
      if (!existingMember) {
        await tx.orm.public.CourseMember.create({
          courseId: currentRequest.courseId,
          userId: currentRequest.requestedById,
          role: currentRequest.requestedRole,
        });
      }
    }
    return tx.orm.public.CourseRequest.where({ id }).update({ status });
  });
}
