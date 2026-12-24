import { Prisma } from "@prisma/client";
import cookieParser from "cookie-parser";
import cors from "cors";
import express, { type Express } from "express";
import helmet from "helmet";
import { prisma as defaultPrisma } from "./db/prisma.js";
import { createJwtAuthMiddleware } from "./middleware/authJwt.js";
import { errorHandler, notFoundHandler } from "./middleware/errorHandler.js";
import {
  createAuthRouter,
  type AuthRouterDeps,
  type SafeUserProfile,
} from "./routes/auth.js";
import {
  createHabitsRouter,
  type HabitsRouterDeps,
} from "./routes/habits.js";
import { healthRouter } from "./routes/health.js";
import { createIngestRouter, type IngestRouterDeps } from "./routes/ingest.js";
import {
  createMetricsRouter,
  type MetricsRouterDeps,
} from "./routes/metrics.js";
import { createInsightsRouter } from "./routes/insights.js";
import {
  createDashboardWidgetsRouter,
  dashboardWidgetSelectionSchema,
  type DashboardWidgetsRouterDeps,
} from "./routes/dashboardWidgets.js";
import { createTasksRouter, type TasksRouterDeps } from "./routes/tasks.js";

export interface AppOptions {
  clientUrl?: string;
  corsOrigin?: string;
  jwtSecret?: string;
  cookieSecure?: boolean;
  ingestDeps?: IngestRouterDeps;
  authDeps?: AuthRouterDeps;
  habitsDeps?: HabitsRouterDeps;
  tasksDeps?: TasksRouterDeps;
  metricsDeps?: MetricsRouterDeps;
  dashboardWidgetsDeps?: DashboardWidgetsRouterDeps;
}

function toNumberOrNull(value: Prisma.Decimal | null): number | null {
  return value === null ? null : Number(value);
}

function mapSafeUser(user: {
  id: string;
  email: string;
  name: string | null;
  timezone: string;
  apiKeyPrefix: string | null;
  weightGoalKg: Prisma.Decimal | null;
  stepsGoal: number | null;
  createdAt: Date;
  updatedAt: Date;
}): SafeUserProfile {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    timezone: user.timezone,
    apiKeyPrefix: user.apiKeyPrefix,
    weightGoalKg: toNumberOrNull(user.weightGoalKg),
    stepsGoal: user.stepsGoal,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

async function syncStepHabitsForDate(
  userId: string,
  date: Date,
  steps: number
): Promise<void> {
  const user = await defaultPrisma.user.findUnique({
    where: { id: userId },
    select: { stepsGoal: true },
  });
  if (!user?.stepsGoal || steps < user.stepsGoal) return;

  const stepHabits = await defaultPrisma.habit.findMany({
    where: {
      userId,
      archived: false,
      name: { contains: "step", mode: "insensitive" },
    },
    select: { id: true },
  });

  if (stepHabits.length === 0) return;

  await Promise.all(
    stepHabits.map((habit) =>
      defaultPrisma.habitLog.upsert({
        where: { habitId_date: { habitId: habit.id, date } },
        create: {
          userId,
          habitId: habit.id,
          date,
          completed: true,
        },
        update: {
          completed: true,
        },
      })
    )
  );
}

function createDefaultIngestDeps(): IngestRouterDeps {
  return {
    async findUserByApiKeyHash(apiKeyHash) {
      const user = await defaultPrisma.user.findUnique({
        where: { apiKeyHash },
        select: {
          id: true,
          timezone: true,
          apiKeyHash: true,
        },
      });
      if (!user || !user.apiKeyHash) return null;
      return {
        id: user.id,
        timezone: user.timezone,
        apiKeyHash: user.apiKeyHash,
      };
    },
    async upsertStepLog({ userId, date, steps, source }) {
      const saved = await defaultPrisma.stepLog.upsert({
        where: {
          userId_date: { userId, date },
        },
        create: {
          userId,
          date,
          steps,
          source,
        },
        update: {
          steps,
          source,
        },
        select: {
          id: true,
          date: true,
          steps: true,
          source: true,
          updatedAt: true,
        },
      });
      await syncStepHabitsForDate(userId, date, steps);
      return saved;
    },
    async upsertScreenTimeLog({ userId, date, minutes }) {
      const saved = await defaultPrisma.screenTimeLog.upsert({
        where: {
          userId_date: { userId, date },
        },
        create: {
          userId,
          date,
          minutes,
        },
        update: {
          minutes,
        },
        select: {
          date: true,
          minutes: true,
        },
      });
      return saved;
    },
  };
}

function createDefaultAuthDeps(
  getJwtSecret: () => string | undefined,
  cookieSecure: boolean
): AuthRouterDeps {
  return {
    getJwtSecret,
    cookieSecure,
    async findUserByEmail(email) {
      const user = await defaultPrisma.user.findUnique({
        where: { email },
        select: {
          id: true,
          email: true,
          name: true,
          passwordHash: true,
          timezone: true,
          apiKeyPrefix: true,
          weightGoalKg: true,
          stepsGoal: true,
          createdAt: true,
          updatedAt: true,
        },
      });
      if (!user) return null;
      return {
        ...mapSafeUser(user),
        passwordHash: user.passwordHash,
      };
    },
    async findUserById(id) {
      const user = await defaultPrisma.user.findUnique({
        where: { id },
        select: {
          id: true,
          email: true,
          name: true,
          timezone: true,
          apiKeyPrefix: true,
          weightGoalKg: true,
          stepsGoal: true,
          createdAt: true,
          updatedAt: true,
        },
      });
      return user ? mapSafeUser(user) : null;
    },
    async createUser(data) {
      const user = await defaultPrisma.user.create({
        data: {
          email: data.email,
          passwordHash: data.passwordHash,
          name: data.name,
          timezone: data.timezone,
        },
        select: {
          id: true,
          email: true,
          name: true,
          timezone: true,
          apiKeyPrefix: true,
          weightGoalKg: true,
          stepsGoal: true,
          createdAt: true,
          updatedAt: true,
        },
      });
      return mapSafeUser(user);
    },
    async updateApiKey(userId, data) {
      await defaultPrisma.user.update({
        where: { id: userId },
        data: {
          apiKeyHash: data.apiKeyHash,
          apiKeyPrefix: data.apiKeyPrefix,
        },
      });
    },
  };
}

function createDefaultDashboardWidgetsDeps(
  requireAuth: ReturnType<typeof createJwtAuthMiddleware>
): DashboardWidgetsRouterDeps {
  return {
    requireAuth,
    async getWidgets(userId) {
      const user = await defaultPrisma.user.findUnique({
        where: { id: userId },
        select: { dashboardWidgets: true },
      });
      return user
        ? dashboardWidgetSelectionSchema.parse(user.dashboardWidgets)
        : null;
    },
    async saveWidgets(userId, widgets) {
      const user = await defaultPrisma.user.update({
        where: { id: userId },
        data: { dashboardWidgets: widgets },
        select: { dashboardWidgets: true },
      });
      return dashboardWidgetSelectionSchema.parse(user.dashboardWidgets);
    },
  };
}

function createDefaultHabitsDeps(
  requireAuth: HabitsRouterDeps["requireAuth"]
): HabitsRouterDeps {
  return {
    requireAuth,
    async listHabitsWithLogs(userId, from, to, includeArchived = false) {
      const habits = await defaultPrisma.habit.findMany({
        where: includeArchived ? { userId } : { userId, archived: false },
        orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
        include: {
          logs: {
            where: {
              userId,
              completed: true,
              date: { gte: from, lte: to },
            },
            orderBy: { date: "asc" },
            select: { date: true },
          },
        },
      });
      return habits.map((habit) => ({
        id: habit.id,
        userId: habit.userId,
        name: habit.name,
        sortOrder: habit.sortOrder,
        archived: habit.archived,
        createdAt: habit.createdAt,
        updatedAt: habit.updatedAt,
        logDates: habit.logs.map((log) => log.date),
      }));
    },
    async createHabit(userId, data) {
      let sortOrder = data.sortOrder;
      if (sortOrder === undefined) {
        const agg = await defaultPrisma.habit.aggregate({
          where: { userId },
          _max: { sortOrder: true },
        });
        sortOrder = (agg._max.sortOrder ?? -1) + 1;
      }
      return defaultPrisma.habit.create({
        data: {
          userId,
          name: data.name,
          sortOrder,
        },
      });
    },
    async reorderHabits(userId, orderedIds) {
      return defaultPrisma.$transaction(async (tx) => {
        const owned = await tx.habit.findMany({
          where: { userId, id: { in: orderedIds } },
          select: { id: true },
        });
        if (owned.length !== orderedIds.length) {
          return null;
        }

        await Promise.all(
          orderedIds.map((id, index) =>
            tx.habit.update({
              where: { id },
              data: { sortOrder: index },
            })
          )
        );

        return tx.habit.findMany({
          where: { userId, archived: false },
          orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
        });
      });
    },
    async updateHabit(userId, habitId, data) {
      const existing = await defaultPrisma.habit.findFirst({
        where: { id: habitId, userId },
        select: { id: true },
      });
      if (!existing) return null;
      return defaultPrisma.habit.update({
        where: { id: existing.id },
        data,
      });
    },
    async deleteHabit(userId, habitId) {
      const result = await defaultPrisma.habit.deleteMany({
        where: { id: habitId, userId },
      });
      return result.count > 0;
    },
    async setOrToggleHabitLog(userId, habitId, date, completed) {
      const habit = await defaultPrisma.habit.findFirst({
        where: { id: habitId, userId },
        select: { id: true },
      });
      if (!habit) return null;

      const existing = await defaultPrisma.habitLog.findUnique({
        where: { habitId_date: { habitId, date } },
        select: { id: true, completed: true },
      });
      const nextCompleted = completed ?? !(existing?.completed ?? false);

      const log = await defaultPrisma.habitLog.upsert({
        where: { habitId_date: { habitId, date } },
        create: {
          userId,
          habitId,
          date,
          completed: nextCompleted,
        },
        update: {
          completed: nextCompleted,
        },
        select: {
          habitId: true,
          date: true,
          completed: true,
        },
      });
      return log;
    },
  };
}

function createDefaultTasksDeps(
  requireAuth: TasksRouterDeps["requireAuth"]
): TasksRouterDeps {
  return {
    requireAuth,
    async listTasks(userId) {
      return defaultPrisma.task.findMany({
        where: { userId },
        orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
      });
    },
    async createTask(userId, data) {
      let sortOrder = data.sortOrder;
      if (sortOrder === undefined) {
        const agg = await defaultPrisma.task.aggregate({
          where: { userId },
          _max: { sortOrder: true },
        });
        sortOrder = (agg._max.sortOrder ?? -1) + 1;
      }
      return defaultPrisma.task.create({
        data: {
          userId,
          text: data.text,
          sortOrder,
        },
      });
    },
    async reorderTasks(userId, orderedIds) {
      return defaultPrisma.$transaction(async (tx) => {
        const owned = await tx.task.findMany({
          where: { userId, id: { in: orderedIds } },
          select: { id: true },
        });
        if (owned.length !== orderedIds.length) {
          return null;
        }

        await Promise.all(
          orderedIds.map((id, index) =>
            tx.task.update({
              where: { id },
              data: { sortOrder: index },
            })
          )
        );

        return tx.task.findMany({
          where: { userId },
          orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
        });
      });
    },
    async updateTask(userId, taskId, data) {
      const existing = await defaultPrisma.task.findFirst({
        where: { id: taskId, userId },
        select: { id: true },
      });
      if (!existing) return null;
      return defaultPrisma.task.update({
        where: { id: existing.id },
        data,
      });
    },
    async deleteTask(userId, taskId) {
      const result = await defaultPrisma.task.deleteMany({
        where: { id: taskId, userId },
      });
      return result.count > 0;
    },
  };
}

function createDefaultMetricsDeps(
  requireAuth: MetricsRouterDeps["requireAuth"]
): MetricsRouterDeps {
  return {
    requireAuth,
    async getMetrics(userId, range) {
      const dateFilter: Prisma.DateTimeFilter = {};
      if (range.from) dateFilter.gte = range.from;
      if (range.to) dateFilter.lte = range.to;
      const hasDateFilter = range.from !== undefined || range.to !== undefined;

      const [user, weights, steps] = await Promise.all([
        defaultPrisma.user.findUnique({
          where: { id: userId },
          select: { weightGoalKg: true, stepsGoal: true },
        }),
        defaultPrisma.weightLog.findMany({
          where: hasDateFilter ? { userId, date: dateFilter } : { userId },
          orderBy: { date: "asc" },
          select: { id: true, date: true, weightKg: true, updatedAt: true },
        }),
        defaultPrisma.stepLog.findMany({
          where: hasDateFilter ? { userId, date: dateFilter } : { userId },
          orderBy: { date: "asc" },
          select: { id: true, date: true, steps: true, source: true, updatedAt: true },
        }),
      ]);

      return {
        weights: weights.map((w) => ({
          id: w.id,
          date: w.date,
          weightKg: Number(w.weightKg),
          updatedAt: w.updatedAt,
        })),
        steps,
        weightGoalKg: user ? toNumberOrNull(user.weightGoalKg) : null,
        stepsGoal: user ? user.stepsGoal : null,
      };
    },
    async upsertWeight(userId, date, weightKg) {
      const saved = await defaultPrisma.weightLog.upsert({
        where: { userId_date: { userId, date } },
        create: {
          userId,
          date,
          weightKg: new Prisma.Decimal(weightKg),
        },
        update: {
          weightKg: new Prisma.Decimal(weightKg),
        },
        select: { id: true, date: true, weightKg: true, updatedAt: true },
      });
      return {
        id: saved.id,
        date: saved.date,
        weightKg: Number(saved.weightKg),
        updatedAt: saved.updatedAt,
      };
    },
    async deleteWeight(userId, date) {
      const result = await defaultPrisma.weightLog.deleteMany({
        where: { userId, date },
      });
      return result.count > 0;
    },
    async upsertSteps(userId, date, steps, source) {
      const saved = await defaultPrisma.stepLog.upsert({
        where: { userId_date: { userId, date } },
        create: { userId, date, steps, source },
        update: { steps, source },
        select: { id: true, date: true, steps: true, source: true, updatedAt: true },
      });
      await syncStepHabitsForDate(userId, date, steps);
      return saved;
    },
    async updateGoals(userId, data) {
      const prismaData: Prisma.UserUpdateInput = {};
      if (data.weightGoalKg !== undefined) {
        prismaData.weightGoalKg =
          data.weightGoalKg === null ? null : new Prisma.Decimal(data.weightGoalKg);
      }
      if (data.stepsGoal !== undefined) {
        prismaData.stepsGoal = data.stepsGoal;
      }

      const updated = await defaultPrisma.user.update({
        where: { id: userId },
        data: prismaData,
        select: { weightGoalKg: true, stepsGoal: true },
      });
      return {
        weightGoalKg: toNumberOrNull(updated.weightGoalKg),
        stepsGoal: updated.stepsGoal,
      };
    },
  };
}

function parseAllowedOrigins(rawOrigin: string): string[] | true {
  const trimmed = rawOrigin.trim();
  if (trimmed === "*") return true;
  return trimmed
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
}

export function createApp(options: AppOptions = {}): Express {
  const app = express();
  app.set("trust proxy", 1);

  const allowedOrigins = parseAllowedOrigins(
    options.clientUrl ??
      options.corsOrigin ??
      process.env.CLIENT_URL ??
      "http://localhost:5173"
  );
  const getJwtSecret = () => options.jwtSecret ?? process.env.JWT_SECRET;
  const cookieSecure = options.cookieSecure ?? process.env.COOKIE_SECURE === "true";
  const requireJwt = createJwtAuthMiddleware(getJwtSecret);

  app.use(helmet());
  app.use(
    cors({
      origin: allowedOrigins,
      credentials: true,
      methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
      allowedHeaders: ["Content-Type", "Authorization", "x-api-key"],
    })
  );
  app.use(cookieParser());
  app.use(express.json({ limit: "100kb" }));

  app.use("/api/health", healthRouter);
  app.use(
    "/api/auth",
    createAuthRouter(options.authDeps ?? createDefaultAuthDeps(getJwtSecret, cookieSecure))
  );
  app.use(
    "/api/habits",
    createHabitsRouter(options.habitsDeps ?? createDefaultHabitsDeps(requireJwt))
  );
  app.use(
    "/api/tasks",
    createTasksRouter(options.tasksDeps ?? createDefaultTasksDeps(requireJwt))
  );
  app.use(
    "/api/metrics",
    createMetricsRouter(options.metricsDeps ?? createDefaultMetricsDeps(requireJwt))
  );
  app.use(
    "/api/dashboard/widgets",
    createDashboardWidgetsRouter(
      options.dashboardWidgetsDeps ?? createDefaultDashboardWidgetsDeps(requireJwt)
    )
  );
  app.use("/api/insights", createInsightsRouter(requireJwt));
  app.use(
    "/api/ingest",
    createIngestRouter(options.ingestDeps ?? createDefaultIngestDeps())
  );

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}