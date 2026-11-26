import { Router } from "express";
import { authMiddleware } from "../../middleware/authenticate.ts";
import { requirePermission } from "../../middleware/require-permission.ts";
import { asyncHandler } from "../../utils/async-handler.ts";
import { clearMyWordFamiliarityController, getMyWordNotesController, getMyWordPreferencesController, listUsersController, setMyWordFamiliarityController, updateMyWordLearningStatusController, updateMyWordNotesController, updateMyWordPreferencesController, updateUserStatusController } from "./users.controller.ts";

const usersRouter = Router();

usersRouter.get(
  "/me/words/:wordId/preferences",
  authMiddleware,
  requirePermission("vocabulary.view"),
  asyncHandler(getMyWordPreferencesController),
);
usersRouter.put(
  "/me/words/:wordId/preferences",
  authMiddleware,
  requirePermission("vocabulary.view"),
  asyncHandler(updateMyWordPreferencesController),
);
usersRouter.put(
  "/me/words/:wordId/familiarity",
  authMiddleware,
  requirePermission("vocabulary.view"),
  asyncHandler(setMyWordFamiliarityController),
);
usersRouter.put(
  "/me/words/:wordId/learning-status",
  authMiddleware,
  requirePermission("vocabulary.view"),
  asyncHandler(updateMyWordLearningStatusController),
);
usersRouter.delete(
  "/me/words/:wordId/familiarity",
  authMiddleware,
  requirePermission("vocabulary.view"),
  asyncHandler(clearMyWordFamiliarityController),
);
usersRouter.get(
  "/me/words/:wordId/notes",
  authMiddleware,
  requirePermission("vocabulary.view"),
  asyncHandler(getMyWordNotesController),
);
usersRouter.put(
  "/me/words/:wordId/notes",
  authMiddleware,
  requirePermission("vocabulary.view"),
  asyncHandler(updateMyWordNotesController),
);

usersRouter.get(
  "/",
  authMiddleware,
  requirePermission("users.view"),
  asyncHandler(listUsersController),
);

usersRouter.patch(
  "/:userId/status",
  authMiddleware,
  requirePermission("users.suspend"),
  asyncHandler(updateUserStatusController),
);

export default usersRouter;
