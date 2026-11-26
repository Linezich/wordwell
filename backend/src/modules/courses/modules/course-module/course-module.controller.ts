import type { Response } from "express";
import { AppError } from "../../../../errors/app-error.ts";
import type { AuthRequest } from "../../../../middleware/authenticate.ts";
import { createCourseModuleSchema, updateCourseModuleSchema } from "./course-module.validation.ts";
import { createCourseModule, deleteCourseModule, getCourseModule, getCourseModules, publishCourseModule, updateCourseModule } from "./course-module.service.ts";

function param(value: string | string[] | undefined, label: string) {
  if (typeof value !== "string") throw new AppError(400, `Invalid ${label}`);
  return value;
}

export async function createCourseModuleController(req: AuthRequest, res: Response) {
  const result = createCourseModuleSchema.safeParse(req.body);
  if (!result.success) {
    res.status(400).json({ message: "Validation failed", errors: result.error.issues });
    return;
  }
  if (!req.user) throw new AppError(401, "Unauthorized");
  const module = await createCourseModule(param(req.params.courseId, "course id"), result.data, req.user.id);
  res.status(201).json(module);
}

export async function getCourseModulesController(req: AuthRequest, res: Response) {
  if (!req.user) throw new AppError(401, "Unauthorized");
  res.status(200).json(await getCourseModules(param(req.params.courseId, "course id"), req.user.id));
}

export async function getCourseModuleController(req: AuthRequest, res: Response) {
  if (!req.user) throw new AppError(401, "Unauthorized");
  res.status(200).json(await getCourseModule(param(req.params.id, "module id"), req.user.id));
}

export async function updateCourseModuleController(req: AuthRequest, res: Response) {
  const result = updateCourseModuleSchema.safeParse(req.body);
  if (!result.success) {
    res.status(400).json({ message: "Validation failed", errors: result.error.issues });
    return;
  }
  if (!req.user) throw new AppError(401, "Unauthorized");
  res.status(200).json(await updateCourseModule(param(req.params.id, "module id"), result.data, req.user.id));
}

export async function publishCourseModuleController(req: AuthRequest, res: Response) {
  if (!req.user) throw new AppError(401, "Unauthorized");
  res.status(200).json(await publishCourseModule(param(req.params.id, "module id"), req.user.id));
}

export async function deleteCourseModuleController(req: AuthRequest, res: Response) {
  if (!req.user) throw new AppError(401, "Unauthorized");
  res.status(200).json(await deleteCourseModule(param(req.params.id, "module id"), req.user.id));
}
