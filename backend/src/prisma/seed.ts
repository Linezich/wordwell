import { isSimpleLessonQuiz } from "../modules/courses/modules/lesson/simple-lesson.utils.ts";
import { connectDatabase, db } from "./db.ts";

const roles = [
  {
    name: "STUDENT",
    description: "Standard language-learning account",
  },
  {
    name: "MENTOR",
    description: "Supports students and reviews their progress",
  },
  {
    name: "EDITOR",
    description: "Creates and manages learning content",
  },
  {
    name: "ADMIN",
    description: "Manages platform operations",
  },
  {
    name: "SUPER_ADMIN",
    description: "Has full platform access",
  },
];

const plans = [
  {
    code: "FREE",
    name: "Free",
    description: "Free language-learning plan",
    price: 0,
    currency: "USD",
    billingPeriod: "NONE",
    status: "ACTIVE",
  },
  {
    code: "PRO_MONTHLY",
    name: "Pro Monthly",
    description: "Monthly Pro subscription",
    // Placeholder until product pricing is decided; existing prices are preserved.
    price: 0,
    currency: "USD",
    billingPeriod: "MONTHLY",
    status: "ACTIVE",
  },
  {
    code: "PRO_YEARLY",
    name: "Pro Yearly",
    description: "Yearly Pro subscription",
    price: 0,
    currency: "USD",
    billingPeriod: "YEARLY",
    status: "ACTIVE",
  },
];

const features = [
  {
    code: "basic_progress",
    name: "Basic Progress",
    description: "Basic learning-progress tracking",
  },
  {
    code: "advanced_progress",
    name: "Advanced Progress",
    description: "Detailed learning-progress tracking",
  },
  {
    code: "mentor_chat",
    name: "Mentor Chat",
    description: "Chat with language mentors",
  },
  {
    code: "video_sessions",
    name: "Video Sessions",
    description: "Attend video sessions with mentors",
  },
  {
    code: "unlimited_reviews",
    name: "Unlimited Reviews",
    description: "Unlimited lesson and exercise reviews",
  },
  {
    code: "offline_content",
    name: "Offline Content",
    description: "Access downloaded learning content",
  },
  {
    code: "advanced_statistics",
    name: "Advanced Statistics",
    description: "Advanced learning statistics",
  },
];

const exerciseTypes = [
  { code: "MULTIPLE_CHOICE", name: "Multiple Choice" },
  { code: "FILL_BLANK", name: "Fill the Blank" },
  { code: "MATCHING", name: "Matching" },
  { code: "TRANSLATION", name: "Translation" },
  { code: "LISTENING", name: "Listening" },
  { code: "SPEAKING", name: "Speaking" },
];

const exerciseTypeCodes = new Set(exerciseTypes.map(({ code }) => code));

const permissions = [
  // ===============================
  // USERS
  // ===============================

  {
    name: "users.view",
    description: "View platform users",
  },
  {
    name: "users.edit",
    description: "Edit platform users",
  },
  {
    name: "users.suspend",
    description: "Suspend platform users",
  },

  // ===============================
  // ROLES / PERMISSIONS
  // ===============================

  {
    name: "roles.view",
    description: "View roles",
  },
  {
    name: "roles.assign",
    description: "Assign roles to users",
  },
  {
    name: "permissions.manage",
    description: "Manage role permissions",
  },

  // ===============================
  // VOCABULARY
  // ===============================

  {
    name: "vocabulary.view",
    description: "View vocabulary content",
  },
  {
    name: "vocabulary.create",
    description: "Create vocabulary content",
  },
  {
    name: "vocabulary.edit",
    description: "Edit vocabulary content",
  },
  {
    name: "vocabulary.publish",
    description: "Publish vocabulary content",
  },
  {
    name: "vocabulary.delete",
    description: "Delete vocabulary content",
  },
  {
    name: "vocabulary.delete_all",
    description: "Archive the entire vocabulary catalog (super-admin only)",
  },

  // ===============================
  // COURSES
  // ===============================

  {
    name: "course.view",
    description: "View courses",
  },
  {
    name: "course.create",
    description: "Create courses",
  },
  {
    name: "course.edit",
    description: "Edit courses",
  },
  {
    name: "course.publish",
    description: "Publish courses",
  },
  {
    name: "course.delete",
    description: "Delete courses",
  },

  // ===============================
  // COURSE MODULES
  // ===============================

  {
    name: "course.module.view",
    description: "View course modules",
  },
  {
    name: "course.module.create",
    description: "Create course modules",
  },
  {
    name: "course.module.edit",
    description: "Edit course modules",
  },
  {
    name: "course.module.delete",
    description: "Delete course modules",
  },

  // ===============================
  // LESSONS
  // ===============================

  {
    name: "lesson.view",
    description: "View lessons",
  },
  {
    name: "lesson.create",
    description: "Create lessons",
  },
  {
    name: "lesson.edit",
    description: "Edit lessons",
  },
  {
    name: "lesson.delete",
    description: "Delete lessons",
  },
  {
    name: "lesson.publish",
    description: "Publish lessons",
  },

  // ===============================
  // GRAMMAR
  // ===============================

  {
    name: "grammar.view",
    description: "View grammar content",
  },
  {
    name: "grammar.create",
    description: "Create grammar content",
  },
  {
    name: "grammar.edit",
    description: "Edit grammar content",
  },
  {
    name: "grammar.delete",
    description: "Delete grammar content",
  },

  // ===============================
  // EXERCISES
  // ===============================

  {
    name: "exercise.view",
    description: "View exercises",
  },
  {
    name: "exercise.create",
    description: "Create exercises",
  },
  {
    name: "exercise.edit",
    description: "Edit exercises",
  },
  {
    name: "exercise.publish",
    description: "Publish exercises",
  },
  {
    name: "exercise.delete",
    description: "Delete exercises",
  },

  // ===============================
  // MENTOR
  // ===============================

  {
    name: "mentor.students.view",
    description: "View assigned students",
  },
  {
    name: "mentor.assignments.manage",
    description: "Manage student assignments",
  },
  {
    name: "mentor.feedback.create",
    description: "Provide student feedback",
  },

  // ===============================
  // SUBSCRIPTIONS
  // ===============================

  {
    name: "subscriptions.view",
    description: "View subscriptions",
  },
  {
    name: "subscriptions.manage",
    description: "Manage subscriptions",
  },

  // ===============================
  // ANALYTICS
  // ===============================

  {
    name: "analytics.view",
    description: "View platform analytics",
  },
];

const rolePermissions: Record<string, string[]> = {
  STUDENT: [
    "course.view",
    "course.module.view",
    "lesson.view",
    "vocabulary.view",
    "grammar.view",
    "exercise.view",
  ],

  MENTOR: [
    "course.view",
    "course.module.view",
    "lesson.view",
    "vocabulary.view",
    "grammar.view",
    "exercise.view",
    "mentor.students.view",
    "mentor.assignments.manage",
    "mentor.feedback.create",
  ],

  EDITOR: [
    // courses
    "course.view",
    "course.create",
    "course.edit",
    "course.module.view",
    "course.module.create",
    "course.module.edit",
    "course.module.delete",
    "lesson.view",
    "lesson.create",
    "lesson.edit",
    "lesson.delete",

    // vocabulary
    "vocabulary.view",
    "vocabulary.create",
    "vocabulary.edit",
    "vocabulary.publish",

    // grammar
    "grammar.view",
    "grammar.create",
    "grammar.edit",

    // exercises
    "exercise.view",
    "exercise.create",
    "exercise.edit",
    "exercise.publish",
    "exercise.delete",
  ],

  ADMIN: [
    "users.view",
    "users.edit",
    "users.suspend",

    "roles.view",
    "roles.assign",

    "vocabulary.view",
    "vocabulary.create",
    "vocabulary.edit",
    "vocabulary.publish",
    "vocabulary.delete",

    "course.view",
    "course.create",
    "course.edit",
    "course.publish",
    "course.delete",

    "course.module.view",
    "course.module.create",
    "course.module.edit",
    "course.module.delete",

    "lesson.view",
    "lesson.create",
    "lesson.edit",
    "lesson.delete",
    "lesson.publish",

    "grammar.view",
    "grammar.create",
    "grammar.edit",
    "grammar.delete",

    "exercise.view",
    "exercise.create",
    "exercise.edit",
    "exercise.publish",
    "exercise.delete",

    "subscriptions.view",
    "subscriptions.manage",

    "analytics.view",
  ],

  SUPER_ADMIN: permissions.map((permission) => permission.name),
};

const planFeatures: Record<string, string[]> = {
  FREE: ["basic_progress"],

  PRO_MONTHLY: features.map((feature) => feature.code),

  PRO_YEARLY: features.map((feature) => feature.code),
};

let pendingSeed: Promise<void> | undefined;

async function runSeed(): Promise<void> {
  await connectDatabase();

  for (const role of roles) {
    await db.orm.public.Role.upsert({
      create: role,

      update: {
        description: role.description,
      },

      conflictOn: {
        name: role.name,
      },
    });
  }

  for (const plan of plans) {
    const existingPlan = await db.orm.public.Plan.where({ code: plan.code }).first();
    if (!existingPlan) await db.orm.public.Plan.create(plan);
  }

  for (const feature of features) {
    await db.orm.public.Feature.upsert({
      create: feature,

      update: {
        name: feature.name,
        description: feature.description,
      },

      conflictOn: {
        code: feature.code,
      },
    });
  }

  for (const exerciseType of exerciseTypes) {
    await db.orm.public.ExerciseType.upsert({
      create: exerciseType,
      update: { name: exerciseType.name },
      conflictOn: { code: exerciseType.code },
    });
  }

  for (const permission of permissions) {
    await db.orm.public.Permission.upsert({
      create: permission,

      update: {
        description: permission.description,
      },

      conflictOn: {
        name: permission.name,
      },
    });
  }

  for (const [roleName, permissionNames] of Object.entries(rolePermissions)) {
    const role = await db.orm.public.Role.where({
      name: roleName,
    }).first();

    if (!role) {
      throw new Error(`Seed role not found: ${roleName}`);
    }

    for (const permissionName of permissionNames) {
      const permission = await db.orm.public.Permission.where({
        name: permissionName,
      }).first();

      if (!permission) {
        throw new Error(`Seed permission not found: ${permissionName}`);
      }

      await db.orm.public.RolePermission.upsert({
        create: {
          roleId: role.id,
          permissionId: permission.id,
        },

        update: {},

        conflictOn: {
          roleId: role.id,
          permissionId: permission.id,
        },
      });
    }
  }

  for (const [planCode, featureCodes] of Object.entries(planFeatures)) {
    const plan = await db.orm.public.Plan.where({
      code: planCode,
    }).first();

    if (!plan) {
      throw new Error(`Seed plan not found: ${planCode}`);
    }

    for (const featureCode of featureCodes) {
      const feature = await db.orm.public.Feature.where({
        code: featureCode,
      }).first();

      if (!feature) {
        throw new Error(`Seed feature not found: ${featureCode}`);
      }

      await db.orm.public.PlanFeature.upsert({
        create: {
          planId: plan.id,
          featureId: feature.id,
          enabled: true,
        },

        update: {
          enabled: true,
        },

        conflictOn: {
          planId: plan.id,
          featureId: feature.id,
        },
      });
    }
  }

  // Backfill the structured exercise type and lesson assignment for exercises
  // created before the exercise engine was introduced.
  const existingExercises = await db.orm.public.Exercise.all();
  for (const exercise of existingExercises) {
    // Authoring documents and immutable lesson quiz snapshots are not legacy exercises.
    if (exercise.type === "VOCABULARY_AUTHORING" || isSimpleLessonQuiz(exercise.data)) continue;
    const dataType = typeof exercise.data === "object" && exercise.data !== null && !Array.isArray(exercise.data)
      ? (exercise.data as Record<string, unknown>).type
      : undefined;
    const preferredCode = typeof dataType === "string" && exerciseTypeCodes.has(dataType)
      ? dataType
      : exerciseTypeCodes.has(exercise.type)
        ? exercise.type
        : exercise.type === "LISTENING" || exercise.type === "SPEAKING" || exercise.type === "TRANSLATION"
          ? exercise.type
          : "MULTIPLE_CHOICE";
    const exerciseType = await db.orm.public.ExerciseType.where({ code: preferredCode }).first();
    const legacyTitle = typeof exercise.data === "object" && exercise.data !== null && !Array.isArray(exercise.data) && typeof (exercise.data as Record<string, unknown>).question === "string"
      ? (exercise.data as Record<string, string>).question
      : `${preferredCode.replaceAll("_", " ")} exercise`;

    if (exercise.lessonId) {
      const assignment = await db.orm.public.LessonExercise
        .where({ lessonId: exercise.lessonId, exerciseId: exercise.id })
        .first();
      let order = assignment?.order;
      if (!assignment) {
        const assignments = await db.orm.public.LessonExercise.where({ lessonId: exercise.lessonId }).all();
        order = assignments.length ? Math.max(...assignments.map((item) => item.order)) + 1 : 0;
        await db.orm.public.LessonExercise.create({
          lessonId: exercise.lessonId,
          exerciseId: exercise.id,
          order,
        });
      }
      await db.orm.public.Exercise.where({ id: exercise.id }).update({
        ...(exerciseType && !exercise.typeId ? { typeId: exerciseType.id } : {}),
        type: preferredCode,
        ...(exercise.title === "Untitled exercise" ? { title: legacyTitle } : {}),
        order,
      });
    } else {
      await db.orm.public.Exercise.where({ id: exercise.id }).update({
        ...(exerciseType && !exercise.typeId ? { typeId: exerciseType.id } : {}),
        type: preferredCode,
        ...(exercise.title === "Untitled exercise" ? { title: legacyTitle } : {}),
      });
    }
  }

  // Backfill OWNER memberships for courses created before team access existed.
  const existingCourses = await db.orm.public.Course.all();
  for (const course of existingCourses) {
    const membership = await db.orm.public.CourseMember
      .where({ courseId: course.id, userId: course.createdById })
      .first();
    if (!membership) {
      await db.orm.public.CourseMember.create({
        courseId: course.id,
        userId: course.createdById,
        role: "OWNER",
      });
    }
    const accessRule = await db.orm.public.CourseAccessRule.where({ courseId: course.id }).first();
    if (!accessRule) {
      await db.orm.public.CourseAccessRule.create({ courseId: course.id, type: "FREE" });
    }
  }
}

export function seed(): Promise<void> {
  pendingSeed ??= runSeed().catch((error: unknown) => {
    pendingSeed = undefined;
    throw error;
  });

  return pendingSeed;
}
