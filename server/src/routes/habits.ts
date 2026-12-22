import { Router, type RequestHandler } from "express";
import { HttpError } from "../middleware/errorHandler.js";
import {
  createHabitSchema,
  dateKeySchema,
  dateRangeQuerySchema,
  toggleHabitLogSchema,
  updateHabitSchema,
} from "../schemas/habits.js";
import {
  formatDateKey,
  getMonthBoundsInTimeZone,
  parseIsoDateKey,
} from "../utils/date.js";

export interface HabitRecord {
  id: string;
  userId: string;
  name: string;
  sortOrder: number;
  archived: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface HabitWithLogsRecord extends HabitRecord {
  logDates: Date[];
}

export interface HabitUpdateInput {
  name?: string;
  sortOrder?: number;
  archived?: boolean;
}

export interface HabitsRouterDeps {
  requireAuth: RequestHandler;
  listHabitsWithLogs: (
    userId: string,
    from: Date,
    to: Date,
    includeArchived?: boolean
  ) => Promise<HabitWithLogsRecord[]>;
  createHabit: (
    userId: string,
    data: { name: string; sortOrder?: number }
  ) => Promise<HabitRecord>;
  reorderHabits: (
    userId: string,
    orderedIds: string[]
  ) => Promise<HabitRecord[] | null>;
  updateHabit: (
    userId: string,
    habitId: string,
    data: HabitUpdateInput
  ) => Promise<HabitRecord | null>;
  deleteHabit: (userId: string, habitId: string) => Promise<boolean>;
  setOrToggleHabitLog: (
    userId: string,
    habitId: string,
    date: Date,
    completed?: boolean
  ) => Promise<{ habitId: string; date: Date; completed: boolean } | null>;
}

function serializeHabit(habit: HabitRecord) {
  return {
    id: habit.id,
    name: habit.name,
    sortOrder: habit.sortOrder,
    archived: habit.archived,
    createdAt: habit.createdAt.toISOString(),
    updatedAt: habit.updatedAt.toISOString(),
  };
}

export function createHabitsRouter(deps: HabitsRouterDeps): Router {
  const router = Router();
  router.use(deps.requireAuth);

  router.get("/", async (req, res) => {
    const user = req.user;
    if (!user) throw new HttpError(401, "Authentication required");

    const query = dateRangeQuerySchema.parse(req.query);
    const defaultBounds = getMonthBoundsInTimeZone(user.timezone);
    const fromKey = query.from ?? defaultBounds.from;
    const toKey = query.to ?? defaultBounds.to;
    const includeArchived = req.query.includeArchived === "true";

    if (fromKey > toKey) {
      throw new HttpError(400, "from date must be on or before to date");
    }

    const habits = await deps.listHabitsWithLogs(
      user.id,
      parseIsoDateKey(fromKey),
      parseIsoDateKey(toKey),
      includeArchived
    );

    res.status(200).json({
      from: fromKey,
      to: toKey,
      habits: habits.map((habit) => ({
        ...serializeHabit(habit),
        logs: habit.logDates.map(formatDateKey).sort(),
      })),
    });
  });

  router.post("/", async (req, res) => {
    const user = req.user;
    if (!user) throw new HttpError(401, "Authentication required");

    const parsed = createHabitSchema.parse(req.body);
    const payload: { name: string; sortOrder?: number } = { name: parsed.name };
    if (parsed.sortOrder !== undefined) {
      payload.sortOrder = parsed.sortOrder;
    }

    const habit = await deps.createHabit(user.id, payload);
    res.status(201).json({ habit: serializeHabit(habit) });
  });

  router.patch("/reorder", async (req, res) => {
    const user = req.user;
    if (!user) throw new HttpError(401, "Authentication required");

    const rawIds = (req.body as { orderedIds?: unknown })?.orderedIds;
    if (
      !Array.isArray(rawIds) ||
      rawIds.length === 0 ||
      rawIds.some((id) => typeof id !== "string" || !id.trim())
    ) {
      throw new HttpError(400, "orderedIds must be a non-empty array of habit IDs");
    }

    const orderedIds = Array.from(new Set(rawIds.map((id) => id.trim())));
    const reordered = await deps.reorderHabits(user.id, orderedIds);
    if (!reordered) throw new HttpError(404, "One or more habits were not found");

    res.status(200).json({ habits: reordered.map(serializeHabit) });
  });

  router.patch("/:id", async (req, res) => {
    const user = req.user;
    if (!user) throw new HttpError(401, "Authentication required");

    const habitId = req.params.id?.trim();
    if (!habitId) throw new HttpError(400, "Habit ID is required");

    const parsed = updateHabitSchema.parse(req.body);
    const updateData: HabitUpdateInput = {};
    if (parsed.name !== undefined) updateData.name = parsed.name;
    if (parsed.sortOrder !== undefined) updateData.sortOrder = parsed.sortOrder;
    if (parsed.archived !== undefined) updateData.archived = parsed.archived;

    const updated = await deps.updateHabit(user.id, habitId, updateData);
    if (!updated) throw new HttpError(404, "Habit not found");

    res.status(200).json({ habit: serializeHabit(updated) });
  });

  router.delete("/:id", async (req, res) => {
    const user = req.user;
    if (!user) throw new HttpError(401, "Authentication required");

    const habitId = req.params.id?.trim();
    if (!habitId) throw new HttpError(400, "Habit ID is required");

    const deleted = await deps.deleteHabit(user.id, habitId);
    if (!deleted) throw new HttpError(404, "Habit not found");

    res.status(200).json({ deleted: true, id: habitId });
  });

  router.put("/:id/logs/:date", async (req, res) => {
    const user = req.user;
    if (!user) throw new HttpError(401, "Authentication required");

    const habitId = req.params.id?.trim();
    if (!habitId) throw new HttpError(400, "Habit ID is required");

    const dateKey = dateKeySchema.parse(req.params.date);
    const body = toggleHabitLogSchema.parse(req.body ?? {});

    const result = await deps.setOrToggleHabitLog(
      user.id,
      habitId,
      parseIsoDateKey(dateKey),
      body.completed
    );

    if (!result) throw new HttpError(404, "Habit not found");

    res.status(200).json({
      habitId: result.habitId,
      date: formatDateKey(result.date),
      completed: result.completed,
    });
  });

  return router;
}