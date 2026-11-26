import bcrypt from "bcrypt";
import { Temporal } from "@js-temporal/polyfill";

import { generateToken } from "../../config/jwt.ts";
import { AppError } from "../../errors/app-error.ts";
import { db } from "../../prisma/db.ts";

import {
  generateRefreshToken,
  getRefreshTokenExpiration,
  hashToken,
} from "./token.service.ts";

type RegisterInput = {
  email: string;
  password: string;
  username: string;
  firstName?: string;
  lastName?: string;
};

type PublicUserInput = {
  id: string;
  email: string;
  username: string;
  firstName: string | null;
  lastName: string | null;
  avatarUrl: string | null;
  status: string;
};

type RefreshSessionLink = { replacedByTokenId: string | null };

let dummyPasswordHash: Promise<string> | undefined;

function getDummyPasswordHash(): Promise<string> {
  dummyPasswordHash ??= bcrypt.hash("invalid-login-password", 10);
  return dummyPasswordHash;
}

async function revokeReplacementChain(
  firstId: string,
  now: Temporal.Instant,
  findSession: (id: string) => Promise<RefreshSessionLink | null>,
  revokeSession: (id: string) => Promise<unknown>,
): Promise<void> {
  const visited = new Set<string>();
  let sessionId: string | null = firstId;

  while (sessionId && !visited.has(sessionId)) {
    visited.add(sessionId);
    const session = await findSession(sessionId);
    if (!session) break;
    await revokeSession(sessionId);
    sessionId = session.replacedByTokenId;
  }
}

function normalizeEmail(
  email: string,
): string {
  return email
    .trim()
    .toLowerCase();
}

function normalizeUsername(
  username: string,
): string {
  return username
    .trim()
    .toLowerCase();
}

function publicUser(
  user: PublicUserInput,
) {
  return {
    id: user.id,
    email: user.email,
    username: user.username,
    firstName: user.firstName,
    lastName: user.lastName,
    avatarUrl: user.avatarUrl,
    status: user.status,
  };
}

export async function registerUser(
  input: RegisterInput,
) {
  const email =
    normalizeEmail(input.email);

  const username =
    normalizeUsername(
      input.username,
    );

  const passwordHash =
    await bcrypt.hash(
      input.password,
      10,
    );

  const [existingEmail, existingUsername] = await Promise.all([
    db.orm.public.User.where({ email }).first(),
    db.orm.public.User.where({ username }).first(),
  ]);
  if (existingEmail || existingUsername) {
    throw new AppError(409, "Account details are unavailable");
  }

  return db.transaction(
    async (tx) => {
      const studentRole =
        await tx.orm.public.Role
          .where({
            name: "STUDENT",
          })
          .first();

      if (!studentRole) {
        throw new Error(
          "Default STUDENT role is not configured",
        );
      }

      const freePlan =
        await tx.orm.public.Plan
          .where({
            code: "FREE",
          })
          .first();

      if (!freePlan) {
        throw new Error(
          "Default FREE plan is not configured",
        );
      }

      const user =
        await tx.orm.public.User.create({
          email,
          passwordHash,
          username,

          firstName:
            input.firstName?.trim() ??
            null,

          lastName:
            input.lastName?.trim() ??
            null,
        });

      await tx.orm.public.UserRole.create({
        userId: user.id,
        roleId: studentRole.id,
      });

      await tx.orm.public.Subscription.create({
        userId: user.id,
        planId: freePlan.id,
      });

      return publicUser(user);
    },
  );
}

export async function loginUser(
  emailInput: string,
  password: string,
) {
  const email =
    normalizeEmail(emailInput);

  const user =
    await db.orm.public.User
      .where({ email })
      .first();
  const isPasswordValid =
    await bcrypt.compare(
      password,
      user?.passwordHash ?? await getDummyPasswordHash(),
    );

  if (!user || user.status !== "ACTIVE" || !isPasswordValid) {
    throw new AppError(
      401,
      "Invalid credentials",
    );
  }

  const refreshToken =
    generateRefreshToken();

  let accessToken = "";

  const now =
    Temporal.Now.instant();

  await db.transaction(
    async (tx) => {
      const credentialLock = await tx.orm.public.User
        .where({ id: user.id, status: "ACTIVE", passwordHash: user.passwordHash })
        .update({ passwordHash: user.passwordHash });
      if (!credentialLock) throw new AppError(401, "Invalid credentials");

      const session = await tx.orm.public.RefreshToken.create({
        userId: user.id,

        tokenHash:
          hashToken(refreshToken),

        expiresAt:
          getRefreshTokenExpiration(),
      });

      accessToken = generateToken({ id: user.id, email: user.email }, session.id);

      await tx.orm.public.User
        .where({
          id: user.id,
        })
        .update({
          lastLoginAt: now,
          updatedAt: now,
        });
    },
  );

  return {
    accessToken,
    refreshToken,
    user: publicUser(user),
  };
}

export async function refreshAccessToken(
  refreshToken: string,
) {
  const tokenHash =
    hashToken(refreshToken);

  const storedToken =
    await db.orm.public.RefreshToken
      .where({ tokenHash })
      .first();

  const now = Temporal.Now.instant();

  if (
    !storedToken ||
    storedToken.revokedAt
  ) {
    if (storedToken?.replacedByTokenId) {
      // A request that reads the old token after rotation is treated as strict
      // reuse: revoke its descendants even if the direct replacement is still
      // active. The failed-consume branch below handles pre-read duplicates
      // differently, so timing currently changes the outcome.
      await db.transaction(async (tx) => revokeReplacementChain(
        storedToken.replacedByTokenId!,
        now,
        async (id) => tx.orm.public.RefreshToken.where({ id }).first(),
        async (id) => tx.orm.public.RefreshToken.where({ id }).update({ revokedAt: now }),
      ));
    }
    throw new AppError(
      401,
      "Invalid refresh token",
    );
  }

  if (
    Temporal.Instant.compare(
      storedToken.expiresAt,
      now,
    ) <= 0
  ) {
    throw new AppError(
      401,
      "Refresh token expired",
    );
  }

  const nextRefreshToken = generateRefreshToken();
  let nextAccessToken = "";

  await db.transaction(
    async (tx) => {
      // User suspension and refresh use the same user-row lock. If suspension
      // commits first, no replacement session is minted; if refresh gets the
      // lock first, suspension revokes the newly created session afterward.
      const userBeforeLock = await tx.orm.public.User.where({ id: storedToken.userId }).first();
      if (!userBeforeLock) throw new AppError(401, "Invalid refresh token");
      const userLocked = await tx.orm.public.User
        .where({ id: userBeforeLock.id, status: userBeforeLock.status })
        .update({ status: userBeforeLock.status });
      if (!userLocked) throw new AppError(401, "Invalid refresh token");
      const user = await tx.orm.public.User.where({ id: storedToken.userId }).first();
      if (!user || user.status !== "ACTIVE") {
        throw new AppError(401, "Invalid refresh token");
      }

      // Atomically consume the old token. A concurrent refresh then matches no
      // row and cannot mint a second valid refresh/access-token pair.
      const consumed = await tx.orm.public.RefreshToken
        .where({ id: storedToken.id, revokedAt: null })
        .where((token) => token.expiresAt.gt(now))
        .update({ revokedAt: now, lastUsedAt: now });

      if (!consumed) {
        // Another refresh may have consumed this token after our initial read.
        // If its replacement is still active, this is consistent with a
        // concurrent duplicate refresh: reject this request, but preserve the
        // winner's cookie. Once that replacement has itself been consumed or
        // rotated, a stale-token replay is treated as reuse and revokes onward.
        const current = await tx.orm.public.RefreshToken.where({ id: storedToken.id }).first();
        if (current?.replacedByTokenId) {
          const replacement = await tx.orm.public.RefreshToken
            .where({ id: current.replacedByTokenId })
            .first();
          const replacementIsStillActive = replacement &&
            !replacement.revokedAt &&
            !replacement.replacedByTokenId &&
            Temporal.Instant.compare(replacement.expiresAt, now) > 0;

          if (!replacementIsStillActive) {
            await revokeReplacementChain(
              current.replacedByTokenId,
              now,
              async (id) => tx.orm.public.RefreshToken.where({ id }).first(),
              async (id) => tx.orm.public.RefreshToken.where({ id }).update({ revokedAt: now }),
            );
          }
        }
        return;
      }

      const replacement = await tx.orm.public.RefreshToken.create({
          userId: user.id,

          tokenHash:
            hashToken(
              nextRefreshToken,
            ),

          expiresAt:
            getRefreshTokenExpiration(),
        });

      await tx.orm.public.RefreshToken.where({ id: storedToken.id })
        .update({ replacedByTokenId: replacement.id });
      nextAccessToken = generateToken({ id: user.id, email: user.email }, replacement.id);
    },
  );

  if (!nextAccessToken) throw new AppError(401, "Invalid refresh token");

  return {
    accessToken: nextAccessToken,

    refreshToken:
      nextRefreshToken,
  };
}

export async function logoutUser(
  refreshToken: string,
): Promise<void> {
  const tokenHash =
    hashToken(refreshToken);

  const storedToken =
    await db.orm.public.RefreshToken
      .where({ tokenHash })
      .first();

  // Logout is idempotent. A missing or
  // revoked token is already logged out.
  if (!storedToken) {
    return;
  }

  const now = Temporal.Now.instant();
  await db.transaction(async (tx) => {
    // Consume the token atomically so a concurrent refresh cannot create a
    // replacement session after logout has already returned.
    const revoked = await tx.orm.public.RefreshToken
      .where({ id: storedToken.id, revokedAt: null })
      .update({ revokedAt: now });
    if (revoked) return;

    const current = await tx.orm.public.RefreshToken
      .where({ id: storedToken.id })
      .first();
    if (current?.replacedByTokenId) {
      await revokeReplacementChain(
        current.replacedByTokenId,
        now,
        async (id) => tx.orm.public.RefreshToken.where({ id }).first(),
        async (id) => tx.orm.public.RefreshToken.where({ id }).update({ revokedAt: now }),
      );
    }
  });
}

export async function changePassword(
  userId: string,
  oldPassword: string,
  newPassword: string,
): Promise<void> {
  const user =
    await db.orm.public.User
      .where({ id: userId })
      .first();

  if (!user) {
    throw new AppError(
      404,
      "User not found",
    );
  }

  const passwordValid =
    await bcrypt.compare(
      oldPassword,
      user.passwordHash,
    );

  if (!passwordValid) {
    throw new AppError(
      400,
      "Old password is incorrect",
    );
  }

  const newPasswordHash =
    await bcrypt.hash(
      newPassword,
      10,
    );

  const now =
    Temporal.Now.instant();

  await db.transaction(
    async (tx) => {
      const updatedUser = await tx.orm.public.User
        .where({
          id: userId,
          status: "ACTIVE",
          passwordHash: user.passwordHash,
        })
        .update({
          passwordHash:
            newPasswordHash,

          updatedAt: now,
        });
      if (!updatedUser) throw new AppError(409, "Password changed; sign in again and retry");

      await tx.orm.public.RefreshToken
        .where({ userId })
        .updateAll({
          revokedAt: now,
        });
    },
  );
}
