import type {
  NextFunction,
  Response,
} from "express";

import { AppError } from "../../errors/app-error.ts";

import type {
  AuthRequest,
} from "../../middleware/authenticate.ts";

import {
  getUserFeatureAccess,
} from "./feature-access.service.ts";

export function requireFeature(
  featureCode: string,
) {
  return async function (
    req: AuthRequest,
    _res: Response,
    next: NextFunction,
  ): Promise<void> {
    try {
      if (!req.user) {
        throw new AppError(
          401,
          "Authentication required",
        );
      }


      const access =
        await getUserFeatureAccess(
          req.user.id,
          featureCode,
        );

      if (!access) {
        throw new AppError(
          403,
          "Your current plan does not include this feature",
        );
      }

      next();
    } catch (error: unknown) {
      next(error);
    }
  };
}