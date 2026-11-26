import { Temporal } from "@js-temporal/polyfill";
import { or } from "@prisma/orm-postgres/orm-client";
import { AppError } from "../../errors/app-error.ts";
import { db } from "../../prisma/db.ts";
import { userHasPermission } from "../../middleware/require-permission.ts";
import { visibleVocabularyWords } from "../vocabulary/vocabulary.visibility.ts";
import { countActiveSuperAdmins, lockSuperAdminRole } from "./super-admin-lock.ts";
import type { MyWordFamiliarityInput, MyWordLearningStatusInput, MyWordNotesInput, MyWordParams, MyWordPreferencesInput, UpdateUserStatusInput, UsersQuery } from "./users.validation.ts";

type TransactionClient = Parameters<Parameters<typeof db.transaction>[0]>[0];

function escapeSearch(value: string): string {
  return value.replace(/[\\%_]/g, "\\$&");
}

export async function listUsers(query: UsersQuery) {
  const search = query.search ? escapeSearch(query.search) : null;
  const matchingUsers = search
    ? db.orm.public.User.where((user) => or(
      user.email.ilike("%" + search + "%"),
      user.username.ilike("%" + search + "%"),
      user.firstName.ilike("%" + search + "%"),
      user.lastName.ilike("%" + search + "%"),
    ))
    : db.orm.public.User;

  const [users, total] = await Promise.all([
    matchingUsers
      .select("id", "email", "username", "firstName", "lastName", "status", "createdAt", "lastLoginAt")
      .orderBy([(user) => user.createdAt.desc(), (user) => user.id.asc()])
      .limit(query.limit)
      .offset(query.offset)
      .all(),
    matchingUsers.aggregate((aggregate) => ({ total: aggregate.count() })),
  ]);

  return {
    items: users,
    pagination: {
      limit: query.limit,
      offset: query.offset,
      total: total.total,
      hasMore: query.offset + users.length < total.total,
    },
  };
}

async function getRoleNames(userId: string): Promise<string[]> {
  const assignments = await db.orm.public.UserRole.where({ userId }).all();
  const roles = await Promise.all(assignments.map((assignment) =>
    db.orm.public.Role.where({ id: assignment.roleId }).first()
  ));
  return roles.flatMap((role) => role ? [role.name] : []);
}

async function getRoleNamesInTransaction(tx: TransactionClient, userId: string): Promise<string[]> {
  const assignments = await tx.orm.public.UserRole.where({ userId }).all();
  const roles = await Promise.all(assignments.map((assignment) =>
    tx.orm.public.Role.where({ id: assignment.roleId }).first()
  ));
  return roles.flatMap((role) => role ? [role.name] : []);
}

async function lockUserRow(tx: TransactionClient, userId: string): Promise<void> {
  const user = await tx.orm.public.User.where({ id: userId }).select("status").first();
  if (!user) throw new AppError(404, "User not found");
  const locked = await tx.orm.public.User.where({ id: userId, status: user.status }).update({ status: user.status });
  if (!locked) throw new AppError(409, "User status changed; refresh and try again");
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

export async function updateUserStatus(
  actorId: string,
  userId: string,
  input: UpdateUserStatusInput,
) {
  const target = await db.orm.public.User.where({ id: userId }).first();
  if (!target) throw new AppError(404, "User not found");
  if (actorId === userId && input.status !== target.status) {
    throw new AppError(400, "You cannot change your own account status");
  }
  if (target.status === input.status) {
    return { id: target.id, status: target.status };
  }

  const [actorRoles, targetRoles] = await Promise.all([
    getRoleNames(actorId),
    getRoleNames(userId),
  ]);
  const actorIsSuperAdmin = actorRoles.includes("SUPER_ADMIN");
  const targetIsPrivileged = targetRoles.some((role) => role === "ADMIN" || role === "SUPER_ADMIN");
  if (targetIsPrivileged && !actorIsSuperAdmin) {
    throw new AppError(403, "Only a SUPER_ADMIN can change an administrator's status");
  }

  const now = Temporal.Now.instant();
  await db.transaction(async (tx) => {
    // Status changes and privileged-role changes share this lock order. It
    // keeps the final SUPER_ADMIN guard correct while role changes are in flight.
    const superAdminRoleId = await lockSuperAdminRole(tx);
    for (const id of [...new Set([actorId, userId])].sort()) await lockUserRow(tx, id);
    const currentTarget = await tx.orm.public.User.where({ id: userId }).first();
    if (!currentTarget) throw new AppError(404, "User not found");
    if (actorId === userId && input.status !== currentTarget.status) {
      throw new AppError(400, "You cannot change your own account status");
    }
    if (currentTarget.status === input.status) return;

    const currentActor = await tx.orm.public.User.where({ id: actorId }).select("status").first();
    if (currentActor?.status !== "ACTIVE" || !(await hasPermissionInTransaction(tx, actorId, "users.suspend"))) {
      throw new AppError(403, "You do not have permission to change user status");
    }

    const currentTargetRoles = await getRoleNamesInTransaction(tx, userId);
    const currentTargetIsPrivileged = currentTargetRoles.some((role) => role === "ADMIN" || role === "SUPER_ADMIN");
    if (currentTargetIsPrivileged) {
      const currentActor = await tx.orm.public.User.where({ id: actorId }).select("status").first();
      const actorAssignment = superAdminRoleId
        ? await tx.orm.public.UserRole.where({ userId: actorId, roleId: superAdminRoleId }).first()
        : null;
      if (currentActor?.status !== "ACTIVE" || !actorAssignment) {
        throw new AppError(403, "Only a SUPER_ADMIN can change an administrator's status");
      }
    }
    if (input.status === "SUSPENDED" && currentTargetRoles.includes("SUPER_ADMIN")) {
      if (!superAdminRoleId || await countActiveSuperAdmins(tx, superAdminRoleId) <= 1) {
        throw new AppError(409, "Cannot suspend the final active SUPER_ADMIN");
      }
    }

    const changed = await tx.orm.public.User
      .where({ id: userId, status: currentTarget.status })
      .update({ status: input.status, updatedAt: now });
    if (!changed) throw new AppError(409, "User status changed; refresh and try again");

    if (input.status === "SUSPENDED") {
      await tx.orm.public.RefreshToken
        .where({ userId, revokedAt: null })
        .update({ revokedAt: now });
    }
  });

  return { id: userId, status: input.status };
}

async function getMySavedWord(userId: string, wordId: string) {
  const savedWord = await db.orm.public.UserWord.where({ userId, wordId, removedAt: null }).first();
  if (!savedWord) throw new AppError(404, "Word is not in your vocabulary");
  const canViewDrafts = await userHasPermission(userId, "vocabulary.publish");
  const word = await visibleVocabularyWords(canViewDrafts, userId).where({ id: wordId }).select("id").first();
  if (!word) {
    throw new AppError(404, "Word is not available");
  }
  return savedWord;
}

export async function getMyWordPreferences(userId: string, params: MyWordParams) {
  const saved = await getMySavedWord(userId, params.wordId);
  return {
    wordId: params.wordId,
    importance: saved.importance,
    usefulness: saved.usefulness,
    wantsToLearn: saved.wantsToLearn,
  };
}

export async function updateMyWordPreferences(userId: string, params: MyWordParams, input: MyWordPreferencesInput) {
  const saved = await getMySavedWord(userId, params.wordId);
  const updated = await db.orm.public.UserWord.where({ id: saved.id }).update({
    ...(input.importance !== undefined ? { importance: input.importance } : {}),
    ...(input.usefulness !== undefined ? { usefulness: input.usefulness } : {}),
    ...(input.wantsToLearn !== undefined ? {
      wantsToLearn: input.wantsToLearn,
      ...(input.wantsToLearn ? { selfReportedKnown: false } : { selfReportedKnown: null }),
    } : {}),
  });
  if (!updated) throw new AppError(409, "Vocabulary entry changed; retry the update");
  return {
    wordId: params.wordId,
    importance: updated.importance,
    usefulness: updated.usefulness,
    wantsToLearn: updated.wantsToLearn,
  };
}

export async function setMyWordFamiliarity(userId: string, params: MyWordParams, input: MyWordFamiliarityInput) {
  const saved = await getMySavedWord(userId, params.wordId);
  const updated = await db.orm.public.UserWord.where({ id: saved.id })
    // Keep the legacy boolean endpoint consistent with the three-stage status:
    // known=false means the learner is still learning, while known=true moves
    // the word out of the learning queue.
    .update(input.known
      ? { selfReportedKnown: true, wantsToLearn: false }
      : { selfReportedKnown: false, wantsToLearn: true });
  if (!updated) throw new AppError(409, "Vocabulary entry changed; retry the update");
  return { wordId: params.wordId, known: updated.selfReportedKnown };
}

export async function updateMyWordLearningStatus(userId: string, params: MyWordParams, input: MyWordLearningStatusInput) {
  const saved = await getMySavedWord(userId, params.wordId);
  const values = input.status === "LEARNING"
    ? { wantsToLearn: true, selfReportedKnown: false }
    : input.status === "ALREADY_KNOW"
      ? { wantsToLearn: false, selfReportedKnown: true }
      : { wantsToLearn: null, selfReportedKnown: null };
  const updated = await db.orm.public.UserWord.where({ id: saved.id }).update(values);
  if (!updated) throw new AppError(409, "Vocabulary entry changed; retry the update");
  return { wordId: params.wordId, status: input.status };
}

export async function clearMyWordFamiliarity(userId: string, params: MyWordParams) {
  const saved = await getMySavedWord(userId, params.wordId);
  await db.orm.public.UserWord.where({ id: saved.id }).update({ selfReportedKnown: null, wantsToLearn: null });
  return { wordId: params.wordId, known: null };
}

export async function getMyWordNotes(userId: string, params: MyWordParams) {
  const saved = await getMySavedWord(userId, params.wordId);
  return { wordId: params.wordId, notes: saved.notes, mnemonic: saved.mnemonic };
}

export async function updateMyWordNotes(userId: string, params: MyWordParams, input: MyWordNotesInput) {
  const saved = await getMySavedWord(userId, params.wordId);
  const normalize = (value: string | null | undefined) => value === "" ? null : value;
  const updated = await db.orm.public.UserWord.where({ id: saved.id }).update({
    ...(input.notes !== undefined ? { notes: normalize(input.notes) } : {}),
    ...(input.mnemonic !== undefined ? { mnemonic: normalize(input.mnemonic) } : {}),
  });
  if (!updated) throw new AppError(409, "Vocabulary entry changed; retry the update");
  return { wordId: params.wordId, notes: updated.notes, mnemonic: updated.mnemonic };
}
