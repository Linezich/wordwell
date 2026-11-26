import type {
  NextFunction,
  Request,
  Response,
} from "express";
import { Temporal } from "@js-temporal/polyfill";

import { verifyToken } from "../config/jwt.ts";
import { AppError } from "../errors/app-error.ts";
import { db } from "../prisma/db.ts";

export interface AuthRequest extends Request {
  user?: {
    id: string;
    email: string;
  };
}

export async function authMiddleware(
  req: AuthRequest,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  const authHeader = req.headers.authorization;

  if (!authHeader) {
    next(
      new AppError(
        401,
        "Authorization header missing",
      ),
    );
    return;
  }

  const [type, token, extra] = authHeader
    .trim()
    .split(/\s+/);

  if (
    type?.toLowerCase() !== "bearer" ||
    !token ||
    extra
  ) {
    next(
      new AppError(
        401,
        "Invalid authorization format",
      ),
    );
    return;
  }

  let userId: string;
  let sessionId: string;

  // Verify the token and validate its identity claim.
  try {
    const payload = verifyToken(token);

    if (
      !payload ||
      typeof payload.id !== "string" ||
      payload.id.trim().length === 0 ||
      typeof payload.sid !== "string" ||
      payload.sid.trim().length === 0
    ) {
      throw new Error("Invalid token identity");
    }

    userId = payload.id;
    sessionId = payload.sid;
  } catch {
    next(
      new AppError(
        401,
        "Invalid or expired token",
      ),
    );
    return;
  }

  // Use the existing database connection.
  try {
    const user = await db.orm.public.User
      .where({
        id: userId,
      })
      .first();

    if (!user || user.status !== "ACTIVE") {
      next(
        new AppError(
          401,
          "Account is unavailable",
        ),
      );
      return;
    }

    const session = await db.orm.public.RefreshToken
      .where({ id: sessionId, userId: user.id })
      .first();
    if (
      !session ||
      session.revokedAt ||
      Temporal.Instant.compare(session.expiresAt, Temporal.Now.instant()) <= 0
    ) {
      next(new AppError(401, "Session is no longer active"));
      return;
    }

    req.user = {
      id: user.id,
      email: user.email,
    };
  } catch (error: unknown) {
    next(error);
    return;
  }

  next();
}
