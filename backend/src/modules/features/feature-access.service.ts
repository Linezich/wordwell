import { Temporal } from "@js-temporal/polyfill";

import { AppError } from "../../errors/app-error.ts";
import { db } from "../../prisma/db.ts";

export async function getUserFeatureAccess(
  userId: string,
  featureCode: string,
) {
  const feature = await db.orm.public.Feature
    .where({ code: featureCode })
    .first();

  if (!feature) {
    throw new AppError(
      500,
      `Feature "${featureCode}" is not configured`,
    );
  }

  const subscriptions = await db.orm.public.Subscription
    .where({
      userId,
      status: "ACTIVE",
    })
    .all();

  const now = Temporal.Now.instant();

  for (const subscription of subscriptions) {
    const hasStarted =
      Temporal.Instant.compare(
        subscription.startsAt,
        now,
      ) <= 0;

    const hasNotExpired =
      !subscription.expiresAt ||
      Temporal.Instant.compare(
        subscription.expiresAt,
        now,
      ) > 0;

    if (!hasStarted || !hasNotExpired) {
      continue;
    }

    const plan = await db.orm.public.Plan
      .where({ id: subscription.planId })
      .first();

    if (plan?.status !== "ACTIVE") {
      continue;
    }

    const planFeature = await db.orm.public.PlanFeature
      .where({
        planId: subscription.planId,
        featureId: feature.id,
        enabled: true,
      })
      .first();

    if (!planFeature) {
      continue;
    }

    return {
      feature: {
        id: feature.id,
        code: feature.code,
        name: feature.name,
      },

      subscriptionId: subscription.id,
      planId: subscription.planId,
      limitValue: planFeature.limitValue,
    };
  }

  return null;
}
