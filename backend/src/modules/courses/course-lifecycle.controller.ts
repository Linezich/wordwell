import type { Response } from "express";
import { AppError } from "../../errors/app-error.ts";
import type { AuthRequest } from "../../middleware/authenticate.ts";
import { assertCanManageMembers } from "./course-access.service.ts";
import {
  enrollInCourse,
  getCourseAccessConfiguration,
  getMyCourses,
  updateCourseAccessConfiguration,
} from "./course-enrollment-access.service.ts";
import { courseAccessConfigurationSchema } from "./course-lifecycle.validation.ts";

function param(value: string | string[] | undefined, label: string) {
  if (typeof value !== "string") throw new AppError(400, `Invalid ${label}`);
  return value;
}

export async function updateCourseAccessController(req: AuthRequest, res: Response) {
  const parsed = courseAccessConfigurationSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ message: "Validation failed", errors: parsed.error.issues });
    return;
  }
  if (!req.user) throw new AppError(401, "Unauthorized");
  const id = param(req.params.id, "course id");
  res.status(200).json(await updateCourseAccessConfiguration(id, req.user.id, parsed.data));
}

export async function getCourseAccessController(req: AuthRequest, res: Response) {
  if (!req.user) throw new AppError(401, "Unauthorized");
  const id = param(req.params.id, "course id");
  await assertCanManageMembers(id, req.user.id);
  res.status(200).json(await getCourseAccessConfiguration(id));
}

export async function enrollController(req: AuthRequest, res: Response) {
  if (!req.user) throw new AppError(401, "Unauthorized");
  res.status(201).json(await enrollInCourse(req.user.id, param(req.params.id, "course id")));
}

export async function myCoursesController(req: AuthRequest, res: Response) {
  if (!req.user) throw new AppError(401, "Unauthorized");
  res.status(200).json(await getMyCourses(req.user.id));
}
