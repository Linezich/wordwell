import type { Response } from "express";
import { AppError } from "../../errors/app-error.ts";
import type { AuthRequest } from "../../middleware/authenticate.ts";

import {
  createPracticeEvent,
  getPracticeEventHistory,
  getPracticeEventById,
} from "./practice-events.service.ts";

import {
  createPracticeEventSchema,
  practiceEventHistoryQuerySchema,
  practiceEventParamsSchema,
} from "./practice-events.validation.ts";

export async function createPracticeEventController(
  req: AuthRequest,
  res: Response,
): Promise<void> {
  if (!req.user) {
    throw new AppError(401, "Authentication required");
  }

  const parsed = createPracticeEventSchema.safeParse(req.body);

  if (!parsed.success) {
    res.status(400).json({
      message: "Validation failed",
      errors: parsed.error.issues,
    });
    return;
  }

  const event = await createPracticeEvent(
    req.user.id,
    parsed.data,
  );

  res.status(201).json(event);
}

export async function getPracticeEventHistoryController(
  req: AuthRequest,
  res: Response,
): Promise<void> {
  if (!req.user) {
    throw new AppError(401, "Authentication required");
  }

  const parsed = practiceEventHistoryQuerySchema.safeParse(
    req.query,
  );

  if (!parsed.success) {
    res.status(400).json({
      message: "Validation failed",
      errors: parsed.error.issues,
    });
    return;
  }

  const history = await getPracticeEventHistory(
    req.user.id,
    parsed.data,
  );

  res.status(200).json(history);
}

export async function getPracticeEventByIdController(
  req: AuthRequest,
  res: Response,
): Promise<void> {
  if (!req.user) {
    throw new AppError(401, "Authentication required");
  }

  const parsed = practiceEventParamsSchema.safeParse(
    req.params,
  );

  if (!parsed.success) {
    res.status(400).json({
      message: "Validation failed",
      errors: parsed.error.issues,
    });
    return;
  }

  const event = await getPracticeEventById(
    req.user.id,
    parsed.data.eventId,
  );

  res.status(200).json(event);
}