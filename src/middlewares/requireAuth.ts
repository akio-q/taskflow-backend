import type { RequestHandler } from "express";
import { AppError } from "./errorHandler.js";
import { db } from "../prisma/db.js";
import { mapUser, type AuthUser } from "../types/auth.js";
import {
  SESSION_COOKIE_NAME,
  SESSION_COOKIE_OPTIONS,
  hashSessionToken,
} from "../utils/auth.js";

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
      sessionId?: string;
    }
  }
}

export function getAuthUser(req: { user?: AuthUser }): AuthUser {
  if (!req.user) {
    throw new AppError(401, "Authentication required");
  }
  return req.user;
}

export const requireAuth: RequestHandler = async (req, res, next) => {
  const rawToken: unknown = req.cookies?.[SESSION_COOKIE_NAME];
  if (typeof rawToken !== "string" || rawToken.length === 0) {
    throw new AppError(401, "Authentication required");
  }

  const tokenHash = hashSessionToken(rawToken);

  const session = await db.orm.public.Sessions.whereUnique({ tokenHash })
    .include("user")
    .first();

  if (!session) {
    res.clearCookie(SESSION_COOKIE_NAME, SESSION_COOKIE_OPTIONS);
    throw new AppError(401, "Authentication required");
  }

  if (session.expiresAt.getTime() <= Date.now()) {
    await db.orm.public.Sessions.where({ id: session.id }).deleteFirst();
    res.clearCookie(SESSION_COOKIE_NAME, SESSION_COOKIE_OPTIONS);
    throw new AppError(401, "Session expired");
  }

  req.user = mapUser(session.user);
  req.sessionId = session.id;
  next();
};
