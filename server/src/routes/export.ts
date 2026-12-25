import { Router, type RequestHandler } from "express";
import { prisma } from "../db/prisma.js";
import { HttpError } from "../middleware/errorHandler.js";
import { formatDateKey } from "../utils/date.js";

export function createExportRouter(requireAuth: RequestHandler): Router {
  const router = Router();
  router.use(requireAuth);

  router.get("/", async (req, res) => {
    const user = req.user;
    if (!user) throw new HttpError(401, "Authentication required");

    const [profile, habits, tasks, weights, steps, screenTime] = await Promise.all([
      prisma.user.findUnique({
        where: { id: user.id },
        select: {
          id: true,
          email: true,
          timezone: true,
          weightGoalKg: true,
          stepsGoal: true,
          createdAt: true,
          updatedAt: true,
        },
      }),
      prisma.habit.findMany({
        where: { userId: user.id },
        orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
        include: {
          logs: {
            where: { userId: user.id },
            orderBy: { date: "asc" },
            select: { id: true, date: true, completed: true, createdAt: true },
          },
        },
      }),
      prisma.task.findMany({
        where: { userId: user.id },
        orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
      }),
      prisma.weightLog.findMany({
        where: { userId: user.id },
        orderBy: { date: "asc" },
      }),
      prisma.stepLog.findMany({
        where: { userId: user.id },
        orderBy: { date: "asc" },
      }),
      prisma.screenTimeLog.findMany({
        where: { userId: user.id },
        orderBy: { date: "asc" },
      }),
    ]);

    if (!profile) throw new HttpError(404, "User not found");

    res.status(200).json({
      version: 1,
      exportedAt: new Date().toISOString(),
      user: {
        id: profile.id,
        email: profile.email,
        timezone: profile.timezone,
        createdAt: profile.createdAt.toISOString(),
        updatedAt: profile.updatedAt.toISOString(),
      },
      goals: {
        weightGoalKg: profile.weightGoalKg === null ? null : Number(profile.weightGoalKg),
        stepsGoal: profile.stepsGoal,
      },
      habits: habits.map((habit) => ({
        id: habit.id,
        name: habit.name,
        sortOrder: habit.sortOrder,
        archived: habit.archived,
        createdAt: habit.createdAt.toISOString(),
        updatedAt: habit.updatedAt.toISOString(),
        logs: habit.logs.map((log) => ({
          id: log.id,
          date: formatDateKey(log.date),
          completed: log.completed,
          createdAt: log.createdAt.toISOString(),
        })),
      })),
      tasks: tasks.map((task) => ({
        id: task.id,
        text: task.text,
        sortOrder: task.sortOrder,
        completed: task.completed,
        completedAt: task.completedAt?.toISOString() ?? null,
        createdAt: task.createdAt.toISOString(),
        updatedAt: task.updatedAt.toISOString(),
      })),
      weights: weights.map((entry) => ({
        id: entry.id,
        date: formatDateKey(entry.date),
        weightKg: Number(entry.weightKg),
        createdAt: entry.createdAt.toISOString(),
        updatedAt: entry.updatedAt.toISOString(),
      })),
      steps: steps.map((entry) => ({
        id: entry.id,
        date: formatDateKey(entry.date),
        steps: entry.steps,
        source: entry.source,
        createdAt: entry.createdAt.toISOString(),
        updatedAt: entry.updatedAt.toISOString(),
      })),
      screenTime: screenTime.map((entry) => ({
        date: formatDateKey(entry.date),
        minutes: entry.minutes,
      })),
    });
  });

  return router;
}
