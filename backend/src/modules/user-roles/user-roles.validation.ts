import { z } from "zod";

export const userIdParamsSchema =
  z.object({
    userId:
      z.string().uuid(
        "Invalid user ID",
      ),
  });

export const userRoleParamsSchema =
  z.object({
    userId:
      z.string().uuid(
        "Invalid user ID",
      ),

    roleId:
      z.string().uuid(
        "Invalid role ID",
      ),
  });

export const assignRoleSchema =
  z.object({
    roleId:
      z.string().uuid(
        "Invalid role ID",
      ),
  });