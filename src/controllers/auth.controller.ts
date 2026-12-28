import type { Request, Response } from "express";
import { AppError } from "../middlewares/errorHandler.js";
import { getAuthUser } from "../middlewares/requireAuth.js";
import { db } from "../prisma/db.js";
import { mapUser, type AuthUser } from "../types/auth.js";
import {
  SESSION_COOKIE_NAME,
  SESSION_COOKIE_OPTIONS,
  SESSION_TTL_MS,
  generateSessionToken,
  hashPassword,
  hashSessionToken,
  verifyPassword,
} from "../utils/auth.js";
import { getSqlState } from "../utils/dbErrors.js";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_PASSWORD_LENGTH = 8;
const MAX_PASSWORD_LENGTH = 128;

interface AuthResponse {
  user: AuthUser;
}

function isObjectBody(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

async function createSessionForUser(
  userId: string,
  res: Response,
): Promise<void> {
  const rawToken = generateSessionToken();
  const tokenHash = hashSessionToken(rawToken);
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);

  await db.orm.public.Sessions.create({
    tokenHash,
    userId,
    expiresAt,
  });

  res.cookie(SESSION_COOKIE_NAME, rawToken, {
    ...SESSION_COOKIE_OPTIONS,
    maxAge: SESSION_TTL_MS,
  });
}

export async function register(
  req: Request<Record<string, never>, unknown, unknown>,
  res: Response<AuthResponse>,
): Promise<void> {
  const body: unknown = req.body;
  if (!isObjectBody(body)) {
    throw new AppError(400, "Request body must be a JSON object");
  }

  const { name, email, password } = body;
  if (typeof name !== "string" || !name.trim()) {
    throw new AppError(400, "Name must be a non-empty string");
  }
  if (typeof email !== "string" || !EMAIL_REGEX.test(email.trim())) {
    throw new AppError(400, "Invalid email");
  }
  if (
    typeof password !== "string" ||
    password.length < MIN_PASSWORD_LENGTH ||
    password.length > MAX_PASSWORD_LENGTH
  ) {
    throw new AppError(
      400,
      `Password must be between ${MIN_PASSWORD_LENGTH} and ${MAX_PASSWORD_LENGTH} characters`,
    );
  }

  const normalizedEmail = email.trim().toLowerCase();
  const passwordHash = await hashPassword(password);

  let createdUser: {
    id: string;
    name: string;
    email: string;
    createdAt: Date;
  };

  try {
    createdUser = await db.orm.public.Users.create({
      name: name.trim(),
      email: normalizedEmail,
      passwordHash,
    });
  } catch (err: unknown) {
    if (getSqlState(err) === "23505") {
      throw new AppError(409, "Email already in use");
    }
    throw err;
  }

  await createSessionForUser(createdUser.id, res);
  res.status(201).json({ user: mapUser(createdUser) });
}

export async function login(
  req: Request<Record<string, never>, unknown, unknown>,
  res: Response<AuthResponse>,
): Promise<void> {
  const body: unknown = req.body;
  if (!isObjectBody(body)) {
    throw new AppError(400, "Request body must be a JSON object");
  }

  const { email, password } = body;
  if (typeof email !== "string" || !email.trim()) {
    throw new AppError(400, "Email is required");
  }
  if (typeof password !== "string" || password.length === 0) {
    throw new AppError(400, "Password is required");
  }

  const normalizedEmail = email.trim().toLowerCase();
  const user = await db.orm.public.Users.whereUnique({
    email: normalizedEmail,
  }).first();

  if (!user || !user.passwordHash) {
    throw new AppError(401, "Invalid email or password");
  }

  const isPasswordValid = await verifyPassword(user.passwordHash, password);
  if (!isPasswordValid) {
    throw new AppError(401, "Invalid email or password");
  }

  await createSessionForUser(user.id, res);
  res.json({ user: mapUser(user) });
}

export async function logout(req: Request, res: Response<void>): Promise<void> {
  const rawToken: unknown = req.cookies?.[SESSION_COOKIE_NAME];

  if (typeof rawToken === "string" && rawToken.length > 0) {
    const tokenHash = hashSessionToken(rawToken);
    await db.orm.public.Sessions.where({ tokenHash }).deleteFirst();
  }

  res.clearCookie(SESSION_COOKIE_NAME, SESSION_COOKIE_OPTIONS);
  res.status(204).send();
}

export async function getMe(
  req: Request,
  res: Response<AuthResponse>,
): Promise<void> {
  res.json({ user: getAuthUser(req) });
}
