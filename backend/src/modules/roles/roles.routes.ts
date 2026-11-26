import {
  Router,
} from "express";

import {
  authMiddleware,
} from "../../middleware/authenticate.ts";

import {
  requirePermission,
} from "../../middleware/require-permission.ts";

import {
  asyncHandler,
} from "../../utils/async-handler.ts";

import {
  listRolesController,
} from "./roles.controller.ts";

const router =
  Router();

router.get(
  "/",
  authMiddleware,
  requirePermission("roles.view"),
  asyncHandler(listRolesController),
);

export default router;