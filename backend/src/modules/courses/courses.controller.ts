import type { Response } from "express";
import type { AuthRequest } from "../../middleware/authenticate.ts";
import { AppError } from "../../errors/app-error.ts";
import { createCourseSchema, updateCourseSchema } from "./courses.validation.ts";
import { createCourse, getCourseById, getCourses, publishCourse, updateCourse } from "./courses.service.ts";

function courseId(req: AuthRequest) {
  if (typeof req.params.id !== "string") throw new AppError(400, "Invalid course id");
  return req.params.id;
}

export async function createCourseController(req: AuthRequest, res: Response) {
  const parsed = createCourseSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ message: "Validation failed", errors: parsed.error.issues });
    return;
  }
  if (!req.user) throw new AppError(401, "Unauthorized");
  const course = await createCourse({ ...parsed.data, createdById: req.user.id });
  res.status(201).json(course);
}

export async function getCoursesController(req: AuthRequest, res: Response) {
  if (!req.user) throw new AppError(401, "Unauthorized");

  res.status(200).json(await getCourses(req.user.id));
}

export async function getCourseController(req: AuthRequest, res: Response) {
  if (!req.user) throw new AppError(401, "Unauthorized");
  res.status(200).json(await getCourseById(courseId(req), req.user.id));
}

export async function updateCourseController(req: AuthRequest, res: Response) {
  const parsed = updateCourseSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ message: "Validation failed", errors: parsed.error.issues });
    return;
  }
  if (!req.user) throw new AppError(401, "Unauthorized");
  res.status(200).json(await updateCourse(courseId(req), parsed.data, req.user.id));
}

export async function publishCourseController(req: AuthRequest, res: Response) {
  if (!req.user) throw new AppError(401, "Unauthorized");
  res.status(200).json(await publishCourse(courseId(req), req.user.id));
}
