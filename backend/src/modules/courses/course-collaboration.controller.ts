import type { Response } from "express";
import { AppError } from "../../errors/app-error.ts";
import type { AuthRequest } from "../../middleware/authenticate.ts";
import { addCourseMember, createCourseRequest, decideCourseRequest, listCourseMembers, listCourseRequests, removeCourseMember, transferCourseOwnership } from "./course-collaboration.service.ts";
import { courseMemberSchema, courseRequestSchema, decideCourseRequestSchema, transferOwnershipSchema } from "./course-collaboration.validation.ts";

function pathParam(value: string | string[] | undefined, label: string) {
  if (typeof value !== "string") throw new AppError(400, `Invalid ${label}`);
  return value;
}

function currentUser(req: AuthRequest) {
  if (!req.user) throw new AppError(401, "Unauthorized");
  return req.user.id;
}

export async function listCourseMembersController(req: AuthRequest, res: Response) {
  res.status(200).json(await listCourseMembers(pathParam(req.params.courseId, "course id"), currentUser(req)));
}

export async function addCourseMemberController(req: AuthRequest, res: Response) {
  const parsed = courseMemberSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ message: "Validation failed", errors: parsed.error.issues });
    return;
  }
  const member = await addCourseMember(pathParam(req.params.courseId, "course id"), currentUser(req), parsed.data.userId, parsed.data.role);
  res.status(201).json(member);
}

export async function removeCourseMemberController(req: AuthRequest, res: Response) {
  res.status(200).json(await removeCourseMember(pathParam(req.params.courseId, "course id"), currentUser(req), pathParam(req.params.userId, "user id")));
}

export async function transferCourseOwnershipController(req: AuthRequest, res: Response) {
  const parsed = transferOwnershipSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ message: "Validation failed", errors: parsed.error.issues });
    return;
  }
  res.status(200).json(await transferCourseOwnership(pathParam(req.params.courseId, "course id"), currentUser(req), parsed.data.userId));
}

export async function createCourseRequestController(req: AuthRequest, res: Response) {
  const parsed = courseRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ message: "Validation failed", errors: parsed.error.issues });
    return;
  }
  const result = await createCourseRequest(pathParam(req.params.courseId, "course id"), currentUser(req), parsed.data.requestedRole);
  res.status(201).json(result);
}

export async function listCourseRequestsController(req: AuthRequest, res: Response) {
  res.status(200).json(await listCourseRequests(pathParam(req.params.courseId, "course id"), currentUser(req)));
}

export async function decideCourseRequestController(req: AuthRequest, res: Response) {
  const parsed = decideCourseRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ message: "Validation failed", errors: parsed.error.issues });
    return;
  }
  res.status(200).json(await decideCourseRequest(pathParam(req.params.id, "request id"), currentUser(req), parsed.data.status));
}
