import type { Request, Response } from "express";
import type { Task } from "../types/task.js";
import { isTaskStatus, type TaskStatus } from "../types/task.js";
import { AppError } from "../middlewares/errorHandler.js";
import { pool } from "../db.js";

interface TaskRow {
  id: string;
  user_id: string;
  title: string;
  description: string | null;
  status: TaskStatus;
  created_at: Date;
}

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isObjectBody(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isUuid(value: string): boolean {
  return UUID_REGEX.test(value);
}

function mapTaskRow(row: TaskRow): Task {
  return {
    id: row.id,
    userId: row.user_id,
    title: row.title,
    ...(row.description !== null && { description: row.description }),
    status: row.status,
    createdAt: row.created_at.getTime(),
  };
}

export async function getTasks(
  req: Request,
  res: Response<Task[]>,
): Promise<void> {
  const { status, search, userId } = req.query;
  const values: string[] = [];
  const conditions: string[] = [];

  if (userId !== undefined) {
    if (typeof userId !== "string" || !isUuid(userId)) {
      throw new AppError(400, "Invalid userId filter");
    }

    values.push(userId);
    conditions.push(`user_id = $${values.length}`);
  }

  if (status !== undefined) {
    if (!isTaskStatus(status)) {
      throw new AppError(400, "Invalid status filter");
    }

    values.push(status);
    conditions.push(`status = $${values.length}`);
  }

  if (search !== undefined) {
    if (typeof search !== "string") {
      throw new AppError(400, "Invalid search query");
    }

    const normalizedSearch = search.trim();
    if (normalizedSearch) {
      values.push(`%${normalizedSearch}%`);
      const param = `$${values.length}`;
      conditions.push(`(title ILIKE ${param} OR description ILIKE ${param})`);
    }
  }

  const whereClause =
    conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

  const result = await pool.query<TaskRow>(
    `SELECT * FROM tasks ${whereClause} ORDER BY created_at DESC`,
    values,
  );

  res.json(result.rows.map(mapTaskRow));
}

export async function getTaskById(
  req: Request<{ id: string }>,
  res: Response<Task>,
): Promise<void> {
  const { id } = req.params;
  if (!isUuid(id)) {
    throw new AppError(400, "Invalid task id");
  }

  const result = await pool.query<TaskRow>(
    "SELECT * FROM tasks WHERE id = $1",
    [id],
  );

  const task = result.rows[0];
  if (!task) {
    throw new AppError(404, "Task not found");
  }

  res.json(mapTaskRow(task));
}

export async function createTask(
  req: Request<Record<string, never>, unknown, unknown>,
  res: Response<Task>,
): Promise<void> {
  const body: unknown = req.body;
  if (!isObjectBody(body)) {
    throw new AppError(400, "Request body must be a JSON object");
  }

  const { userId, title, description } = body;
  if (typeof userId !== "string" || !isUuid(userId)) {
    throw new AppError(400, "Invalid userId");
  }
  if (typeof title !== "string" || !title.trim()) {
    throw new AppError(400, "Title must be a non-empty string");
  }
  if (description !== undefined && typeof description !== "string") {
    throw new AppError(400, "Description must be a string");
  }

  const trimmedTitle = title.trim();
  const trimmedDescription = description?.trim() || null;

  try {
    const result = await pool.query<TaskRow>(
      "INSERT INTO tasks (title, description, user_id) VALUES ($1, $2, $3) RETURNING *",
      [trimmedTitle, trimmedDescription, userId],
    );

    const createdTask = result.rows[0];
    if (!createdTask) {
      throw new AppError(500, "Failed to create task");
    }

    res.status(201).json(mapTaskRow(createdTask));
  } catch (err) {
    if (
      typeof err === "object" &&
      err !== null &&
      "code" in err &&
      err.code === "23503"
    ) {
      throw new AppError(404, "User not found");
    }

    throw err;
  }
}

export async function updateTask(
  req: Request<{ id: string }, unknown, unknown>,
  res: Response<Task>,
): Promise<void> {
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

  const updates: string[] = [];
  const values: (string | null)[] = [];

  if (title !== undefined) {
    if (typeof title !== "string" || !title.trim()) {
      throw new AppError(400, "Title must be a non-empty string");
    }
    values.push(title.trim());
    updates.push(`title = $${values.length}`);
  }

  if (description !== undefined) {
    if (typeof description !== "string") {
      throw new AppError(400, "Description must be a string");
    }

    values.push(description.trim() || null);
    updates.push(`description = $${values.length}`);
  }

  if (status !== undefined) {
    if (!isTaskStatus(status)) {
      throw new AppError(400, "Invalid status");
    }

    values.push(status);
    updates.push(`status = $${values.length}`);
  }

  const result = await pool.query<TaskRow>(
    `UPDATE tasks SET ${updates.join(", ")} WHERE id = $${values.length + 1} RETURNING *`,
    [...values, id],
  );

  const updatedTask = result.rows[0];
  if (!updatedTask) {
    throw new AppError(404, "Task not found");
  }

  res.json(mapTaskRow(updatedTask));
}

export async function deleteTask(
  req: Request<{ id: string }>,
  res: Response<void>,
): Promise<void> {
  const { id } = req.params;
  if (!isUuid(id)) {
    throw new AppError(400, "Invalid task id");
  }

  const result = await pool.query("DELETE FROM tasks WHERE id = $1", [id]);

  if (result.rowCount === 0) {
    throw new AppError(404, "Task not found");
  }

  res.status(204).send();
}
