import express from "express";
import { requestLoggingMiddleware } from "./middleware/request-logging.ts";
import { apiLimiter } from "./middleware/rate-limit.ts";
import { securityHeaders } from "./middleware/security-headers.ts";
import { isShuttingDown } from "./shutdown-state.ts";
import courseRoutes from "./modules/courses/courses.routes.ts";
import {
  errorMiddleware,
  notFoundMiddleware,
} from "./middleware/error-handler.ts";

import authRoutes from "./modules/auth/auth.routes.ts";
import featureRoutes from "./modules/features/features.routes.ts";
import roleRoutes from "./modules/roles/roles.routes.ts";
import userRoleRoutes from "./modules/user-roles/user-roles.routes.ts";
import vocabularyRoutes from "./modules/vocabulary/vocabulary.routes";
import { courseModulesRouter } from "./modules/courses/modules/course-module/course-module.routes.ts";
import { lessonsRouter } from "./modules/courses/modules/lesson/lesson.routes.ts";
import { courseRequestDecisionRouter } from "./modules/courses/course-collaboration.routes.ts";
import { exerciseRouter } from "./modules/courses/modules/exercise/exercise.routes.ts";
import practiceEventsRouter from "./modules/practice-events/practice-events.routes.ts";
import reviewSchedulerRouter from "./modules/review-scheduler/review-scheduler.routes.ts";
import usersRouter from "./modules/users/users.routes.ts";

const app = express();

const trustedProxyHops = process.env.TRUST_PROXY_HOPS;
if (trustedProxyHops !== undefined) {
  if (!/^(0|[1-9]\d*)$/.test(trustedProxyHops)) {
    throw new Error("TRUST_PROXY_HOPS must be a non-negative integer");
  }
  const hopCount = Number(trustedProxyHops);
  if (!Number.isSafeInteger(hopCount)) {
    throw new Error("TRUST_PROXY_HOPS is outside the supported range");
  }
  app.set("trust proxy", hopCount);
}

app.use(requestLoggingMiddleware);
app.use(securityHeaders);

app.get(
  "/health",
  (_req, res) => {
    if (isShuttingDown()) {
      res.status(503).json({ status: "shutting_down", ready: false });
      return;
    }

    res.json({
      status: "ok",
    });
  },
);

// Reject ingress before parsing bodies or invoking rate limits on already-open
// keep-alive connections. /health is registered above to report readiness.
app.use((_req, res, next) => {
  if (!isShuttingDown()) {
    next();
    return;
  }

  res.setHeader("Connection", "close");
  res.status(503).json({ status: "shutting_down" });
});

app.use("/api", apiLimiter);
// Advanced vocabulary documents contain multiple questions and examples.
// Keep larger body allowances scoped to authoring; other endpoints keep the default.
app.use("/api/vocabulary/authoring", express.json({ limit: "2mb" }));
app.use("/api/vocabulary/words/:id/authoring", express.json({ limit: "2mb" }));
app.use("/api/lessons/:lessonId/content", express.json({ limit: "512kb" }));
app.use(express.json());


app.use(
  "/api/auth",
  authRoutes,
);

app.use(
  "/api/roles",
  roleRoutes,
);

app.use(
  "/api/users",
  userRoleRoutes,
);
app.use(
  "/api/users",
  usersRouter,
);

app.use(
  "/api/features",
  featureRoutes,
);
app.use(
  "/api/vocabulary",
  vocabularyRoutes
);
app.use("/api/practice-events", practiceEventsRouter);
app.use("/api/review-scheduler", reviewSchedulerRouter);
app.use(
 "/api/courses",
 courseRoutes,
);
app.use(
  "/api/course-modules",
  courseModulesRouter,
);
app.use(
  "/api/lessons",
  lessonsRouter,
);
app.use(
  "/api/course-requests",
  courseRequestDecisionRouter,
);
app.use("/api", exerciseRouter);
app.use(
  notFoundMiddleware,
);

app.use(
  errorMiddleware,
);


export default app;
