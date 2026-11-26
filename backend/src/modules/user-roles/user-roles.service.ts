import {
  AppError,
} from "../../errors/app-error.ts";

import {
  db,
} from "../../prisma/db.ts";
import { logger } from "../../utils/logger.ts";
import { countActiveSuperAdmins, lockSuperAdminRole } from "../users/super-admin-lock.ts";

type TransactionClient = Parameters<Parameters<typeof db.transaction>[0]>[0];

async function lockUsers(tx: TransactionClient, userIds: string[]): Promise<void> {
  for (const userId of [...new Set(userIds)].sort()) {
    const user = await tx.orm.public.User.where({ id: userId }).first();
    if (!user) throw new AppError(404, "User not found");
    const locked = await tx.orm.public.User.where({ id: userId, status: user.status }).update({ status: user.status });
    if (!locked) throw new AppError(409, "User status changed; refresh and try again");
  }
}

async function assertActiveSuperAdmin(tx: TransactionClient, actorId: string, roleId: string): Promise<void> {
  const actor = await tx.orm.public.User.where({ id: actorId }).select("status").first();
  const assignment = await tx.orm.public.UserRole.where({ userId: actorId, roleId }).first();
  if (actor?.status !== "ACTIVE" || !assignment) {
    throw new AppError(403, "Only an active SUPER_ADMIN can manage privileged roles");
  }
}

async function hasPermissionInTransaction(tx: TransactionClient, userId: string, permissionName: string): Promise<boolean> {
  const permission = await tx.orm.public.Permission.where({ name: permissionName }).first();
  if (!permission) throw new AppError(500, `Permission "${permissionName}" is not configured`);
  const assignments = await tx.orm.public.UserRole.where({ userId }).all();
  for (const assignment of assignments) {
    if (await tx.orm.public.RolePermission.where({ roleId: assignment.roleId, permissionId: permission.id }).first()) {
      return true;
    }
  }
  return false;
}

async function ensureUserExists(
  userId: string,
) {
  const user =
    await db.orm.public.User
      .where({
        id: userId,
      })
      .first();

  if (!user) {
    throw new AppError(
      404,
      "User not found",
    );
  }

  return user;
}

async function findRole(
  roleId: string,
) {
  const role =
    await db.orm.public.Role
      .where({
        id: roleId,
      })
      .first();

  if (!role) {
    throw new AppError(
      404,
      "Role not found",
    );
  }

  return role;
}

async function getRolePermissionNames(tx: TransactionClient, roleId: string): Promise<Set<string>> {
  const grants = await tx.orm.public.RolePermission.where({ roleId }).all();
  const permissions = await Promise.all(grants.map((grant) =>
    tx.orm.public.Permission.where({ id: grant.permissionId }).first()
  ));
  return new Set(permissions.flatMap((permission) =>
    permission ? [permission.name] : []
  ));
}

async function getUserPermissionNames(tx: TransactionClient, userId: string): Promise<Set<string>> {
  const assignments = await tx.orm.public.UserRole.where({ userId }).all();
  const roleGrants = await Promise.all(assignments.map((assignment) =>
    tx.orm.public.RolePermission.where({ roleId: assignment.roleId }).all()
  ));
  const permissionIds = new Set(roleGrants.flatMap((grants) =>
    grants.map((grant) => grant.permissionId)
  ));
  const permissions = await Promise.all([...permissionIds].map((permissionId) =>
    tx.orm.public.Permission.where({ id: permissionId }).first()
  ));
  return new Set(permissions.flatMap((permission) =>
    permission ? [permission.name] : []
  ));
}

async function isSuperAdmin(tx: TransactionClient, userId: string): Promise<boolean> {
  const assignments = await tx.orm.public.UserRole.where({ userId }).all();
  for (const assignment of assignments) {
    const role = await tx.orm.public.Role.where({ id: assignment.roleId }).first();
    if (role?.name === "SUPER_ADMIN") return true;
  }
  return false;
}

async function assertMayManageRole(
  tx: TransactionClient,
  actorId: string,
  roleId: string,
  roleName: string,
): Promise<void> {
  const actorIsSuperAdmin = await isSuperAdmin(tx, actorId);
  if (actorIsSuperAdmin) return;

  const [actorPermissions, targetPermissions] = await Promise.all([
    getUserPermissionNames(tx, actorId),
    getRolePermissionNames(tx, roleId),
  ]);
  if (roleName === "SUPER_ADMIN" || roleName === "ADMIN") {
    throw new AppError(403, "Only a SUPER_ADMIN can assign or remove privileged roles");
  }
  const escalatedPermissions = [...targetPermissions]
    .filter((permission) => !actorPermissions.has(permission));

  if (escalatedPermissions.length > 0) {
    throw new AppError(
      403,
      "You cannot assign a role with permissions you do not have",
    );
  }
}

export async function listUserRoles(
  userId: string,
) {
  await ensureUserExists(userId);

  const assignments =
    await db.orm.public.UserRole
      .where({
        userId,
      })
      .all();

  const roles = [];

  for (const assignment of assignments) {
    const role =
      await db.orm.public.Role
        .where({
          id: assignment.roleId,
        })
        .first();

    if (!role) {
      continue;
    }

    roles.push({
      assignmentId:
        assignment.id,

      assignedAt:
        assignment.assignedAt,

      id:
        role.id,

      name:
        role.name,

      description:
        role.description,
    });
  }

  return roles;
}

export async function assignRoleToUser(
  userId: string,
  roleId: string,
  actorId: string,
  requestId: string,
) {
  await ensureUserExists(userId);

  const role =
    await findRole(roleId);
  const assignment = await db.transaction(async (tx) => {
    const isPrivileged = role.name === "ADMIN" || role.name === "SUPER_ADMIN";
    let superAdminRoleId: string | null = null;
    if (isPrivileged) {
      superAdminRoleId = await lockSuperAdminRole(tx);
      if (!superAdminRoleId) throw new AppError(409, "SUPER_ADMIN role is not configured");
      await assertActiveSuperAdmin(tx, actorId, superAdminRoleId);
    }
    await lockUsers(tx, [actorId, userId]);
    const actor = await tx.orm.public.User.where({ id: actorId }).select("status").first();
    const target = await tx.orm.public.User.where({ id: userId }).select("status").first();
    if (actor?.status !== "ACTIVE") throw new AppError(403, "Your account is not active");
    if (target?.status !== "ACTIVE") throw new AppError(400, "Cannot assign a role to an inactive user");
    if (!(await hasPermissionInTransaction(tx, actorId, "roles.assign"))) {
      throw new AppError(403, "You do not have permission to assign roles");
    }
    await assertMayManageRole(tx, actorId, role.id, role.name);
    if (isPrivileged) await assertActiveSuperAdmin(tx, actorId, superAdminRoleId!);
    const existingAssignment = await tx.orm.public.UserRole.where({ userId, roleId }).first();
    if (existingAssignment) throw new AppError(409, "User already has this role");
    const createdAssignment = await tx.orm.public.UserRole.create({
        userId,
        roleId,
      });
    await tx.orm.public.SecurityAuditEvent.create({
      actorUserId: actorId,
      action: "user_role.assigned",
      targetType: "user",
      targetId: userId,
      targetRoleId: roleId,
      outcome: "SUCCESS",
      requestId,
    });
    return createdAssignment;
  });

  logger.info({
    event: "security_audit",
    action: "user_role.assigned",
    actorUserId: actorId,
    targetUserId: userId,
    targetRoleId: roleId,
    requestId,
  }, "Security-sensitive action completed");

  return {
    assignmentId:
      assignment.id,

    assignedAt:
      assignment.assignedAt,

    role: {
      id:
        role.id,

      name:
        role.name,

      description:
        role.description,
    },
  };
}

export async function removeRoleFromUser(
  userId: string,
  roleId: string,
  actorId: string,
  requestId: string,
): Promise<void> {
  await ensureUserExists(userId);

  const role =
    await findRole(roleId);
  await db.transaction(async (tx) => {
    const isPrivileged = role.name === "ADMIN" || role.name === "SUPER_ADMIN";
    let superAdminRoleId: string | null = null;
    if (isPrivileged) {
      superAdminRoleId = await lockSuperAdminRole(tx);
      if (!superAdminRoleId || (role.name === "SUPER_ADMIN" && superAdminRoleId !== roleId)) {
        throw new AppError(409, "SUPER_ADMIN role changed; retry the operation");
      }
    }

    await lockUsers(tx, [actorId, userId]);
    const actor = await tx.orm.public.User.where({ id: actorId }).select("status").first();
    const target = await tx.orm.public.User.where({ id: userId }).select("status").first();
    if (actor?.status !== "ACTIVE") throw new AppError(403, "Your account is not active");
    if (!(await hasPermissionInTransaction(tx, actorId, "roles.assign"))) {
      throw new AppError(403, "You do not have permission to assign roles");
    }
    await assertMayManageRole(tx, actorId, role.id, role.name);
    if (isPrivileged) await assertActiveSuperAdmin(tx, actorId, superAdminRoleId!);

    const assignment = await tx.orm.public.UserRole.where({ userId, roleId }).first();
    if (!assignment) throw new AppError(404, "User does not have this role");
    if (role.name === "SUPER_ADMIN" && target?.status === "ACTIVE" &&
      await countActiveSuperAdmins(tx, superAdminRoleId!) <= 1) {
      throw new AppError(409, "Cannot remove the final active SUPER_ADMIN");
    }

    await tx.orm.public.UserRole.where({ id: assignment.id }).delete();
    await tx.orm.public.SecurityAuditEvent.create({
      actorUserId: actorId,
      action: "user_role.removed",
      targetType: "user",
      targetId: userId,
      targetRoleId: roleId,
      outcome: "SUCCESS",
      requestId,
    });
  });

  logger.info({
    event: "security_audit",
    action: "user_role.removed",
    actorUserId: actorId,
    targetUserId: userId,
    targetRoleId: roleId,
    requestId,
  }, "Security-sensitive action completed");
}
