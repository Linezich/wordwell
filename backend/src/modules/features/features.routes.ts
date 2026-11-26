import { Router } from "express";

import {
  authMiddleware,
} from "../../middleware/authenticate.ts";

import {
  requireFeature,
} from "./require-feature.ts";

import {
  basicProgressController,
  mentorChatController,
} from "./features.controller.ts";

const router = Router();

router.get(
  "/basic-progress/check",
  authMiddleware,
  requireFeature("basic_progress"),
  basicProgressController,
);

router.get(
  "/mentor-chat/check",
  authMiddleware,
  requireFeature("mentor_chat"),
  mentorChatController,
);

export default router;