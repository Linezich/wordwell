import type { Response } from "express";
import { AppError } from "../../errors/app-error.ts";
import type { AuthRequest } from "../../middleware/authenticate.ts";

import {
  assignRoleToUser,
  listUserRoles,
  removeRoleFromUser,
} from "./user-roles.service.ts";

import {
  assignRoleSchema,
  userIdParamsSchema,
  userRoleParamsSchema,
} from "./user-roles.validation.ts";

export async function listUserRolesController(
  req: AuthRequest,
  res: Response,
): Promise<void> {
  const { userId } =
    userIdParamsSchema.parse(
      req.params,
    );

  const roles =
    await listUserRoles(
      userId,
    );

  res.status(200).json({
    roles,
  });
}

export async function assignUserRoleController(
  req: AuthRequest,
  res: Response,
): Promise<void> {
  const { userId } =
    userIdParamsSchema.parse(
      req.params,
    );

  const { roleId } =
    assignRoleSchema.parse(
      req.body,
    );

  const assignment =
    await assignRoleToUser(
      userId,
      roleId,
      authenticatedUserId(req),
      req.requestId,
    );

  res.status(201).json({
    message:
      "Role assigned successfully",

    assignment,
  });
}

export async function removeUserRoleController(
  req: AuthRequest,
  res: Response,
): Promise<void> {
  const {
    userId,
    roleId,
  } =
    userRoleParamsSchema.parse(
      req.params,
    );

  await removeRoleFromUser(
    userId,
    roleId,
    authenticatedUserId(req),
    req.requestId,
  );

  res.status(200).json({
    message:
      "Role removed successfully",
  });
}

function authenticatedUserId(req: AuthRequest): string {
  if (!req.user) throw new AppError(401, "Authentication required");
  return req.user.id;
}
