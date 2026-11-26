import type {
  NextFunction,
  Response,
} from "express";

import { AppError } from "../errors/app-error.ts";
import { db } from "../prisma/db.ts";

import type {
  AuthRequest,
} from "./authenticate.ts";

export function requirePermission(
  permissionName: string,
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
      if (await userHasPermission(req.user.id, permissionName)) {
        next();
        return;
      }

      throw new AppError(403, "You do not have permission to perform this action");
    } catch (error: unknown) {
      next(error);
    }
  };
}

export async function userHasPermission(userId: string, permissionName: string): Promise<boolean> {
  const permission = await db.orm.public.Permission
    .where({ name: permissionName })
    .first();

  if (!permission) {
    throw new AppError(500, `Permission "${permissionName}" is not configured`);
  }

  const userRoles = await db.orm.public.UserRole.where({ userId }).all();
  for (const userRole of userRoles) {
    const rolePermission = await db.orm.public.RolePermission
      .where({ roleId: userRole.roleId, permissionId: permission.id })
      .first();
    if (rolePermission) return true;
  }
  return false;
}
