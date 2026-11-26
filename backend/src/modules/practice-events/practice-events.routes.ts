import { Router } from "express";
import { authMiddleware } from "../../middleware/authenticate.ts";
import { requirePermission } from "../../middleware/require-permission.ts";
import { asyncHandler } from "../../utils/async-handler.ts";
import { createPracticeEventController, getPracticeEventHistoryController,getPracticeEventByIdController } from "./practice-events.controller.ts";

const practiceEventsRouter = Router();

practiceEventsRouter.post(
  "/",
  authMiddleware,
  requirePermission("vocabulary.view"),
  asyncHandler(createPracticeEventController),
);
practiceEventsRouter.get(
  "/:eventId",
  authMiddleware,
  requirePermission("vocabulary.view"),
  asyncHandler(getPracticeEventByIdController),
);

practiceEventsRouter.get(
  "/",
  authMiddleware,
  requirePermission("vocabulary.view"),
  asyncHandler(getPracticeEventHistoryController),
);
export default practiceEventsRouter;
