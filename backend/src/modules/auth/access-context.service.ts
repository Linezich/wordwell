import { Temporal } from "@js-temporal/polyfill";

import { AppError } from "../../errors/app-error.ts";
import { db } from "../../prisma/db.ts";

export async function getCurrentUserContext(userId: string) {
  const user = await db.orm.public.User
    .where({ id: userId })
    .first();

  if (!user) {
    throw new AppError(404, "User not found");
  }

  if (user.status !== "ACTIVE") {
    throw new AppError(403, "User account is not active");
  }

  const userRoles = await db.orm.public.UserRole
    .where({ userId })
    .all();

  const roles: string[] = [];
  const permissionNames = new Set<string>();

  for (const userRole of userRoles) {
    const role = await db.orm.public.Role
      .where({ id: userRole.roleId })
      .first();

    if (!role) {
      continue;
    }

    roles.push(role.name);

    const rolePermissions = await db.orm.public.RolePermission
      .where({ roleId: role.id })
      .all();

    for (const rolePermission of rolePermissions) {
      const permission = await db.orm.public.Permission
        .where({ id: rolePermission.permissionId })
        .first();

      if (permission) {
        permissionNames.add(permission.name);
      }
    }
  }

  const subscriptions = await db.orm.public.Subscription
    .where({
      userId,
      status: "ACTIVE",
    })
    .all();

  const now = Temporal.Now.instant();

  type SubscriptionRecord = (typeof subscriptions)[number];

  let activeSubscription: SubscriptionRecord | undefined;

  for (const subscription of subscriptions) {
    const hasStarted =
      Temporal.Instant.compare(subscription.startsAt, now) <= 0;

    const hasNotExpired =
      !subscription.expiresAt ||
      Temporal.Instant.compare(subscription.expiresAt, now) > 0;

    if (!hasStarted || !hasNotExpired) {
      continue;
    }

    if (
      !activeSubscription ||
      Temporal.Instant.compare(
        subscription.startsAt,
        activeSubscription.startsAt,
      ) > 0
    ) {
      activeSubscription = subscription;
    }
  }

  if (!activeSubscription) {
    return {
      user: {
        id: user.id,
        email: user.email,
        username: user.username,
        firstName: user.firstName,
        lastName: user.lastName,
        avatarUrl: user.avatarUrl,
        status: user.status,
        emailVerifiedAt: user.emailVerifiedAt,
        lastLoginAt: user.lastLoginAt,
      },
      roles,
      permissions: Array.from(permissionNames).sort(),
      subscription: null,
      plan: null,
      features: [],
    };
  }

  const plan = await db.orm.public.Plan
    .where({ id: activeSubscription.planId })
    .first();

  if (!plan) {
    throw new AppError(
      500,
      "Active subscription plan was not found",
    );
  }

  const planFeatures = await db.orm.public.PlanFeature
    .where({
      planId: plan.id,
      enabled: true,
    })
    .all();

  const features: Array<{
    code: string;
    name: string;
    limitValue: number | null;
  }> = [];

  for (const planFeature of planFeatures) {
    const feature = await db.orm.public.Feature
      .where({ id: planFeature.featureId })
      .first();

    if (!feature) {
      continue;
    }

    features.push({
      code: feature.code,
      name: feature.name,
      limitValue: planFeature.limitValue,
    });
  }

  return {
    user: {
      id: user.id,
      email: user.email,
      username: user.username,
      firstName: user.firstName,
      lastName: user.lastName,
      avatarUrl: user.avatarUrl,
      status: user.status,
      emailVerifiedAt: user.emailVerifiedAt,
      lastLoginAt: user.lastLoginAt,
    },

    roles,

    permissions: Array.from(permissionNames).sort(),

    subscription: {
      id: activeSubscription.id,
      status: activeSubscription.status,
      startsAt: activeSubscription.startsAt,
      expiresAt: activeSubscription.expiresAt,
      cancelledAt: activeSubscription.cancelledAt,
    },

    plan: {
      id: plan.id,
      code: plan.code,
      name: plan.name,
      billingPeriod: plan.billingPeriod,
      status: plan.status,
    },

    features,
  };
}