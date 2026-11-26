import type {
  Request,
  Response,
} from "express";

import {
  AppError,
} from "../../errors/app-error.ts";
import { clearAuthCookies, getRefreshCookie, requireCookieCsrf, setAuthCookies } from "./auth-cookies.ts";

import type {
  AuthRequest,
} from "../../middleware/authenticate.ts";

import {
  asyncHandler,
} from "../../utils/async-handler.ts";

import {
  getCurrentUserContext,
} from "./access-context.service.ts";

import {
  changePassword,
  loginUser,
  logoutUser,
  refreshAccessToken,
  registerUser,
} from "./auth.service.ts";

import {
  changePasswordSchema,
  loginSchema,
  registerSchema,
} from "./auth.validation.ts";

export const registerController =
  asyncHandler(
    async (
      req: Request,
      res: Response,
    ): Promise<void> => {
      const data =
        registerSchema.parse(
          req.body,
        );

      const user =
        await registerUser(data);

      res.status(201).json({
        message: "User created",
        user,
      });
    },
  );

export const loginController =
  asyncHandler(
    async (
      req: Request,
      res: Response,
    ): Promise<void> => {
      const data =
        loginSchema.parse(
          req.body,
        );

      const result =
        await loginUser(
          data.email,
          data.password,
        );
      setAuthCookies(res, result.refreshToken);
      res.status(200).json(
        { accessToken: result.accessToken, user: result.user },
      );
      
    },
  );

export const meController =

  asyncHandler<AuthRequest>(
    async (
      req: AuthRequest,
      res: Response,
    ): Promise<void> => {
      if (!req.user) {
        throw new AppError(
          401,
          "Unauthorized",
        );
      }

      const context =
        await getCurrentUserContext(
          req.user.id,
        );

      res.status(200).json(
        context,
      );
    },
  );

export const refreshController =
  asyncHandler(
    async (
      req: Request,
      res: Response,
    ): Promise<void> => {
      const cookieToken = getRefreshCookie(req);
      if (!cookieToken) throw new AppError(401, "Refresh cookie missing");
      requireCookieCsrf(req);

      const result =
        await refreshAccessToken(
          cookieToken,
        );

      setAuthCookies(res, result.refreshToken);
      res.status(200).json({ accessToken: result.accessToken });
    },
  );
export const logoutController =
  asyncHandler(
    async (
      req: Request,
      res: Response,
    ): Promise<void> => {
      const cookieToken = getRefreshCookie(req);
      if (cookieToken) {
        requireCookieCsrf(req);
        await logoutUser(cookieToken);
      }
      clearAuthCookies(res);

      res.status(200).json({
        message:
          "Logged out successfully",
      });
    },
  );

export const changePasswordController =
  asyncHandler<AuthRequest>(
    async (
      req: AuthRequest,
      res: Response,
    ): Promise<void> => {
      if (!req.user) {
        throw new AppError(
          401,
          "Unauthorized",
        );
      }

      const data =
        changePasswordSchema.parse(
          req.body,
        );

      await changePassword(
        req.user.id,
        data.oldPassword,
        data.newPassword,
      );

      res.status(200).json({
        message:
          "Password changed successfully",
      });
    },
  );
