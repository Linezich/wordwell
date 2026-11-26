import type {
  Request,
  Response,
} from "express";

import {
  listRoles,
} from "./roles.service.ts";

export async function listRolesController(
  _req: Request,
  res: Response,
): Promise<void> {
  const roles =
    await listRoles();

  res.status(200).json({
    roles,
  });
}