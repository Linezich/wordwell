import { randomUUID } from "node:crypto";
import type { RequestHandler } from "express";
import { logger } from "../utils/logger.ts";

declare global {
  namespace Express {
    interface Request {
      requestId: string;
    }
  }
}

export const requestLoggingMiddleware: RequestHandler = (req, res, next) => {
  const requestId = randomUUID();
  const startedAt = process.hrtime.bigint();

  req.requestId = requestId;
  res.setHeader("X-Request-Id", requestId);

  res.once("finish", () => {
    const responseTimeMs = Number(process.hrtime.bigint() - startedAt) / 1_000_000;
    const fields = {
      requestId,
      method: req.method,
      path: req.path,
      statusCode: res.statusCode,
      responseTimeMs: Number(responseTimeMs.toFixed(2)),
    };

    if (res.statusCode >= 500) {
      logger.error(fields, "HTTP request completed");
    } else if (res.statusCode >= 400) {
      logger.warn(fields, "HTTP request completed");
    } else {
      logger.info(fields, "HTTP request completed");
    }
  });

  next();
};
