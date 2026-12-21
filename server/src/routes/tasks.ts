import { Router, type RequestHandler } from "express";
import { HttpError } from "../middleware/errorHandler.js";
import {
  createTaskSchema,
  reorderTasksSchema,
  updateTaskSchema,
} from "../schemas/tasks.js";

export interface TaskRecord {
  id: string;
  userId: string;
  text: string;
  sortOrder: number;
  completed: boolean;
  completedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface TaskUpdateInput {
  text?: string;
  completed?: boolean;
  completedAt?: Date | null;
}

export interface TasksRouterDeps {
  requireAuth: RequestHandler;
  listTasks: (userId: string) => Promise<TaskRecord[]>;
  createTask: (
    userId: string,
    data: { text: string; sortOrder?: number }
  ) => Promise<TaskRecord>;
  reorderTasks: (userId: string, orderedIds: string[]) => Promise<TaskRecord[] | null>;
  updateTask: (
    userId: string,
    taskId: string,
    data: TaskUpdateInput
  ) => Promise<TaskRecord | null>;
  deleteTask: (userId: string, taskId: string) => Promise<boolean>;
}

function serializeTask(task: TaskRecord) {
  return {
    id: task.id,
    text: task.text,
    sortOrder: task.sortOrder,
    completed: task.completed,
    completedAt: task.completedAt ? task.completedAt.toISOString() : null,
    createdAt: task.createdAt.toISOString(),
    updatedAt: task.updatedAt.toISOString(),
  };
}

export function createTasksRouter(deps: TasksRouterDeps): Router {
  const router = Router();
  router.use(deps.requireAuth);

  router.get("/", async (req, res) => {
    const user = req.user;
    if (!user) throw new HttpError(401, "Authentication required");

    const tasks = await deps.listTasks(user.id);
    res.status(200).json({ tasks: tasks.map(serializeTask) });
  });

  router.post("/", async (req, res) => {
    const user = req.user;
    if (!user) throw new HttpError(401, "Authentication required");

    const parsed = createTaskSchema.parse(req.body);
    const payload: { text: string; sortOrder?: number } = { text: parsed.text };
    if (parsed.sortOrder !== undefined) {
      payload.sortOrder = parsed.sortOrder;
    }

    const task = await deps.createTask(user.id, payload);
    res.status(201).json({ task: serializeTask(task) });
  });

  router.patch("/reorder", async (req, res) => {
    const user = req.user;
    if (!user) throw new HttpError(401, "Authentication required");

    const parsed = reorderTasksSchema.parse(req.body);
    const tasks = await deps.reorderTasks(user.id, parsed.orderedIds);
    if (!tasks) {
      throw new HttpError(404, "One or more tasks were not found");
    }

    res.status(200).json({ tasks: tasks.map(serializeTask) });
  });

  router.patch("/:id", async (req, res) => {
    const user = req.user;
    if (!user) throw new HttpError(401, "Authentication required");

    const taskId = req.params.id?.trim();
    if (!taskId) throw new HttpError(400, "Task ID is required");

    const parsed = updateTaskSchema.parse(req.body);
    const updateData: TaskUpdateInput = {};
    if (parsed.text !== undefined) updateData.text = parsed.text;
    if (parsed.completed !== undefined) {
      updateData.completed = parsed.completed;
      updateData.completedAt = parsed.completed ? new Date() : null;
    }

    const updated = await deps.updateTask(user.id, taskId, updateData);
    if (!updated) throw new HttpError(404, "Task not found");

    res.status(200).json({ task: serializeTask(updated) });
  });

  router.delete("/:id", async (req, res) => {
    const user = req.user;
    if (!user) throw new HttpError(401, "Authentication required");

    const taskId = req.params.id?.trim();
    if (!taskId) throw new HttpError(400, "Task ID is required");

    const deleted = await deps.deleteTask(user.id, taskId);
    if (!deleted) throw new HttpError(404, "Task not found");

    res.status(200).json({ deleted: true, id: taskId });
  });

  return router;
}
