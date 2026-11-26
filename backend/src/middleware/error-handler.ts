import type {
  ErrorRequestHandler,
  NextFunction,
  Request,
  Response,
} from "express";

import {
  ZodError,
} from "zod";

import {
  AppError,
} from "../errors/app-error.ts";
import { logger } from "../utils/logger.ts";

type DatabaseError = {
  sqlState?: unknown;
  constraint?: unknown;
};

type RequestBodyError = {
  type?: unknown;
};

function safeErrorFields(error: unknown) {
  if (!error || typeof error !== "object") return { errorType: typeof error };
  const value = error as { name?: unknown; code?: unknown; sqlState?: unknown };
  return {
    errorName: typeof value.name === "string" ? value.name.slice(0, 100) : "UnknownError",
    ...(typeof value.code === "string" ? { errorCode: value.code.slice(0, 40) } : {}),
    ...(typeof value.sqlState === "string" ? { sqlState: value.sqlState.slice(0, 10) } : {}),
  };
}

function getUniqueConstraint(
  error: unknown,
): string | null {
  if (
    typeof error !== "object" ||
    error === null
  ) {
    return null;
  }

  const databaseError =
    error as DatabaseError;

  if (
    databaseError.sqlState !==
    "23505"
  ) {
    return null;
  }

  return typeof databaseError.constraint ===
    "string"
    ? databaseError.constraint
    : null;
}

export function notFoundMiddleware(
  req: Request,
  _res: Response,
  next: NextFunction,
) {
  next(
    new AppError(
      404,
      `Route ${req.method} ${req.originalUrl} not found`,
    ),
  );
}

export const errorMiddleware:
  ErrorRequestHandler = (
    error: unknown,
    _req: Request,
    res: Response,
    _next: NextFunction,
  ) => {
    const requestBodyError =
      typeof error === "object" && error !== null
        ? (error as RequestBodyError)
        : null;

    if (requestBodyError?.type === "entity.parse.failed") {
      res.status(400).json({
        message: "Invalid JSON request body",
      });
      return;
    }

    if (requestBodyError?.type === "entity.too.large") {
      res.status(413).json({
        message: "Request body is too large",
      });
      return;
    }

    if (error instanceof ZodError) {
      res.status(400).json({
        message: "Validation failed",

        errors:
          error.issues.map(
            (issue) => ({
              field:
                issue.path.join("."),

              message:
                issue.message,
            }),
          ),
      });
      return;
    }

    if (error instanceof AppError) {
      res
        .status(error.statusCode)
        .json({
          message: error.message,
        });

      return;
    }

    const uniqueConstraint =
      getUniqueConstraint(error);

    if (uniqueConstraint === "user_email_key" || uniqueConstraint === "user_username_key") {
      res.status(409).json({
        message: "Account details are unavailable",
      });

      return;
    }

    logger.error({
      ...safeErrorFields(error),
      requestId: _req.requestId,
      method: _req.method,
      path: _req.path,
    }, "Unhandled request error");

    res.status(500).json({
      message:
        "Internal server error",
    });
  };
