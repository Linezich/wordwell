import type { Response } from "express";
import { AppError } from "../../errors/app-error.ts";
import type { AuthRequest } from "../../middleware/authenticate.ts";
import {
  myWordFamiliaritySchema,
  myWordLearningStatusSchema,
  myWordNotesSchema,
  myWordParamsSchema,
  myWordPreferencesSchema,
  updateUserStatusSchema,
  userStatusParamsSchema,
  usersQuerySchema,
} from "./users.validation.ts";
import { clearMyWordFamiliarity, getMyWordNotes, getMyWordPreferences, listUsers, setMyWordFamiliarity, updateMyWordLearningStatus, updateMyWordNotes, updateMyWordPreferences, updateUserStatus } from "./users.service.ts";

function authenticatedUserId(req: AuthRequest): string {
  if (!req.user) throw new AppError(401, "Authentication required");
  return req.user.id;
}

export async function listUsersController(req: AuthRequest, res: Response): Promise<void> {
  const parsed = usersQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ message: "Validation failed", errors: parsed.error.issues });
    return;
  }
  res.status(200).json(await listUsers(parsed.data));
}

export async function updateUserStatusController(req: AuthRequest, res: Response): Promise<void> {
  const params = userStatusParamsSchema.safeParse(req.params);
  const body = updateUserStatusSchema.safeParse(req.body);
  if (!params.success || !body.success) {
    const errors = [
      ...(!params.success ? params.error.issues : []),
      ...(!body.success ? body.error.issues : []),
    ];
    res.status(400).json({ message: "Validation failed", errors });
    return;
  }

  const result = await updateUserStatus(
    authenticatedUserId(req),
    params.data.userId,
    body.data,
  );
  res.status(200).json(result);
}

export async function getMyWordPreferencesController(req: AuthRequest, res: Response): Promise<void> {
  const userId = authenticatedUserId(req);
  const params = myWordParamsSchema.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ message: "Validation failed", errors: params.error.issues });
    return;
  }
  res.status(200).json(await getMyWordPreferences(userId, params.data));
}

export async function updateMyWordPreferencesController(req: AuthRequest, res: Response): Promise<void> {
  const userId = authenticatedUserId(req);
  const params = myWordParamsSchema.safeParse(req.params);
  const body = myWordPreferencesSchema.safeParse(req.body);
  if (!params.success || !body.success) {
    res.status(400).json({ message: "Validation failed", errors: [...(params.success ? [] : params.error.issues), ...(body.success ? [] : body.error.issues)] });
    return;
  }
  res.status(200).json(await updateMyWordPreferences(userId, params.data, body.data));
}

export async function setMyWordFamiliarityController(req: AuthRequest, res: Response): Promise<void> {
  const userId = authenticatedUserId(req);
  const params = myWordParamsSchema.safeParse(req.params);
  const body = myWordFamiliaritySchema.safeParse(req.body);
  if (!params.success || !body.success) {
    res.status(400).json({ message: "Validation failed", errors: [...(params.success ? [] : params.error.issues), ...(body.success ? [] : body.error.issues)] });
    return;
  }
  res.status(200).json(await setMyWordFamiliarity(userId, params.data, body.data));
}

export async function updateMyWordLearningStatusController(req: AuthRequest, res: Response): Promise<void> {
  const userId = authenticatedUserId(req);
  const params = myWordParamsSchema.safeParse(req.params);
  const body = myWordLearningStatusSchema.safeParse(req.body);
  if (!params.success || !body.success) {
    res.status(400).json({ message: "Validation failed", errors: [...(params.success ? [] : params.error.issues), ...(body.success ? [] : body.error.issues)] });
    return;
  }
  res.status(200).json(await updateMyWordLearningStatus(userId, params.data, body.data));
}

export async function clearMyWordFamiliarityController(req: AuthRequest, res: Response): Promise<void> {
  const userId = authenticatedUserId(req);
  const params = myWordParamsSchema.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ message: "Validation failed", errors: params.error.issues });
    return;
  }
  res.status(200).json(await clearMyWordFamiliarity(userId, params.data));
}

export async function getMyWordNotesController(req: AuthRequest, res: Response): Promise<void> {
  const userId = authenticatedUserId(req);
  const params = myWordParamsSchema.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ message: "Validation failed", errors: params.error.issues });
    return;
  }
  res.status(200).json(await getMyWordNotes(userId, params.data));
}

export async function updateMyWordNotesController(req: AuthRequest, res: Response): Promise<void> {
  const userId = authenticatedUserId(req);
  const params = myWordParamsSchema.safeParse(req.params);
  const body = myWordNotesSchema.safeParse(req.body);
  if (!params.success || !body.success) {
    res.status(400).json({ message: "Validation failed", errors: [...(params.success ? [] : params.error.issues), ...(body.success ? [] : body.error.issues)] });
    return;
  }
  res.status(200).json(await updateMyWordNotes(userId, params.data, body.data));
}
