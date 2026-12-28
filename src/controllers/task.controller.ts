import type { Request, Response } from "express";
import { or } from "@prisma/orm-postgres/orm-client";
import type { Task } from "../types/task.js";
import { isTaskStatus, type TaskStatus } from "../types/task.js";
import { AppError } from "../middlewares/errorHandler.js";
import { db } from "../prisma/db.js";
import { getSqlState } from "../utils/dbErrors.js";
import { getAuthUser } from "../middlewares/requireAuth.js";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isObjectBody(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isUuid(value: string): boolean {
  return UUID_REGEX.test(value);
}

function mapTask(row: {
  id: string;
  userId: string;
  title: string;
  description: string | null;
  status: string;
  createdAt: Date;
}): Task {
  return {
    id: row.id,
    userId: row.userId,
    title: row.title,
    ...(row.description !== null && { description: row.description }),
    status: row.status as TaskStatus,
    createdAt: row.createdAt.getTime(),
  };
}

export async function getTasks(
  req: Request,
  res: Response<Task[]>,
): Promise<void> {
  const currentUser = getAuthUser(req);
  const { status, search } = req.query;

  let query = db.orm.public.Tasks.where({ userId: currentUser.id });

  if (status !== undefined) {
    if (!isTaskStatus(status)) {
      throw new AppError(400, "Invalid status filter");
    }
    query = query.where({ status });
  }

  if (search !== undefined) {
    if (typeof search !== "string") {
      throw new AppError(400, "Invalid search query");
    }
    const normalizedSearch = search.trim();
    if (normalizedSearch) {
      const pattern = `%${normalizedSearch}%`;
      query = query.where((t) =>
        or(t.title.ilike(pattern), t.description.ilike(pattern)),
      );
    }
  }

  const tasks = await query.orderBy((t) => t.createdAt.desc()).all();
  res.json(tasks.map(mapTask));
}

export async function getTaskById(
  req: Request<{ id: string }>,
  res: Response<Task>,
): Promise<void> {
  const currentUser = getAuthUser(req);

  const { id } = req.params;
  if (!isUuid(id)) {
    throw new AppError(400, "Invalid task id");
  }

  const task = await db.orm.public.Tasks.where({
    id,
    userId: currentUser.id,
  }).first();
  if (!task) {
    throw new AppError(404, "Task not found");
  }

  res.json(mapTask(task));
}

export async function createTask(
  req: Request<Record<string, never>, unknown, unknown>,
  res: Response<Task>,
): Promise<void> {
  const currentUser = getAuthUser(req);

  const body: unknown = req.body;
  if (!isObjectBody(body)) {
    throw new AppError(400, "Request body must be a JSON object");
  }

  const { title, description } = body;
  if (typeof title !== "string" || !title.trim()) {
    throw new AppError(400, "Title must be a non-empty string");
  }
  if (description !== undefined && typeof description !== "string") {
    throw new AppError(400, "Description must be a string");
  }

  try {
    const createdTask = await db.orm.public.Tasks.create({
      title: title.trim(),
      description: description?.trim() || null,
      userId: currentUser.id,
    });

    res.status(201).json(mapTask(createdTask));
  } catch (err: unknown) {
    if (getSqlState(err) === "23503") {
      throw new AppError(401, "Authentication required");
    }
    throw err;
  }
}

export async function updateTask(
  req: Request<{ id: string }, unknown, unknown>,
  res: Response<Task>,
): Promise<void> {
  const currentUser = getAuthUser(req);

  const { id } = req.params;
  if (!isUuid(id)) {
    throw new AppError(400, "Invalid task id");
  }

  const body: unknown = req.body;
  if (!isObjectBody(body)) {
    throw new AppError(400, "Request body must be a JSON object");
  }

  const { title, description, status } = body;
  if (
    title === undefined &&
    description === undefined &&
    status === undefined
  ) {
    throw new AppError(400, "At least one field must be provided");
  }

  const data: {
    title?: string;
    description?: string | null;
    status?: TaskStatus;
  } = {};

  if (title !== undefined) {
    if (typeof title !== "string" || !title.trim()) {
      throw new AppError(400, "Title must be a non-empty string");
    }
    data.title = title.trim();
  }

  if (description !== undefined) {
    if (typeof description !== "string") {
      throw new AppError(400, "Description must be a string");
    }
    data.description = description.trim() || null;
  }

  if (status !== undefined) {
    if (!isTaskStatus(status)) {
      throw new AppError(400, "Invalid status");
    }
    data.status = status;
  }

  const updatedTask = await db.orm.public.Tasks.where({
    id,
    userId: currentUser.id,
  }).updateFirst(data);
  if (!updatedTask) {
    throw new AppError(404, "Task not found");
  }

  res.json(mapTask(updatedTask));
}

export async function deleteTask(
  req: Request<{ id: string }>,
  res: Response<void>,
): Promise<void> {
  const currentUser = getAuthUser(req);

  const { id } = req.params;
  if (!isUuid(id)) {
    throw new AppError(400, "Invalid task id");
  }

  const deletedTask = await db.orm.public.Tasks.where({
    id,
    userId: currentUser.id,
  }).deleteFirst();
  if (!deletedTask) {
    throw new AppError(404, "Task not found");
  }

  res.status(204).send();
}
