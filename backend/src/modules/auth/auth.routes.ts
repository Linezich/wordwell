import { Router } from "express";

import { authMiddleware } from "../../middleware/authenticate.ts";
import { authLimiter } from "../../middleware/rate-limit.ts";

import {
  changePasswordController,
  loginController,
  logoutController,
  meController,
  refreshController,
  registerController,
} from "./auth.controller.ts";

const router = Router();

router.post(
  "/register",
  authLimiter,
  registerController,
);

router.post(
  "/login",
  authLimiter,
  loginController,
);

router.get(
  "/me",
  authMiddleware,
  meController,
);

router.post(
  "/refresh",
  authLimiter,
  refreshController,
);

router.post(
  "/logout",
  logoutController,
);

router.post(
  "/change-password",
  authLimiter,
  authMiddleware,
  changePasswordController,
);

export default router;