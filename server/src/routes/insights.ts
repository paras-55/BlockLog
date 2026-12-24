import { Router, type RequestHandler } from "express";
import { prisma } from "../db/prisma.js";
import { HttpError } from "../middleware/errorHandler.js";
import {
  addDaysToDateKey,
  formatDateKey,
  getTodayDateKeyInTimeZone,
  parseIsoDateKey,
} from "../utils/date.js";
import { calculateWeeklyInsights } from "../services/insights.js";

export function createInsightsRouter(requireAuth: RequestHandler): Router {
  const router = Router();
  router.use(requireAuth);

  router.get("/weekly", async (req, res) => {
    const user = req.user;
    if (!user) throw new HttpError(401, "Authentication required");

    const userData = await prisma.user.findUnique({
      where: { id: user.id },
      select: { timezone: true },
    });
    if (!userData) throw new HttpError(401, "Authentication required");

    const today = getTodayDateKeyInTimeZone(userData.timezone);
    const from = parseIsoDateKey(addDaysToDateKey(today, -89));
    const to = parseIsoDateKey(today);

    const [habits, screenTime, steps] = await Promise.all([
      prisma.habit.findMany({
        where: { userId: user.id, archived: false },
        orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
        select: {
          id: true,
          name: true,
          createdAt: true,
          logs: {
            where: { date: { gte: from, lte: to }, completed: true },
            select: { date: true },
          },
        },
      }),
      prisma.screenTimeLog.findMany({
        where: { userId: user.id, date: { gte: from, lte: to } },
        orderBy: { date: "asc" },
        select: { date: true, minutes: true },
      }),
      prisma.stepLog.findMany({
        where: { userId: user.id, date: { gte: from, lte: to } },
        orderBy: { date: "asc" },
        select: { date: true, steps: true },
      }),
    ]);

    const insights = calculateWeeklyInsights({
      today,
      habits: habits.map((habit) => ({
        id: habit.id,
        name: habit.name,
        createdDate: getTodayDateKeyInTimeZone(userData.timezone, habit.createdAt),
        logDates: habit.logs.map((log) => formatDateKey(log.date)),
      })),
      screenTime: screenTime.map((entry) => ({
        date: formatDateKey(entry.date),
        value: entry.minutes,
      })),
      steps: steps.map((entry) => ({
        date: formatDateKey(entry.date),
        value: entry.steps,
      })),
    });

    res.status(200).json(insights);
  });

  return router;
}
