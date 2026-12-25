import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../app.js";
import { createJwtAuthMiddleware } from "../middleware/authJwt.js";
import type { AuthRouterDeps, AuthUserRecord } from "../routes/auth.js";
import type { HabitRecord, HabitsRouterDeps } from "../routes/habits.js";
import type { IngestRouterDeps } from "../routes/ingest.js";
import type { MetricsRouterDeps, StepLogRecord, WeightLogRecord } from "../routes/metrics.js";
import type { TaskRecord, TasksRouterDeps } from "../routes/tasks.js";
import { hashApiKey } from "../utils/apiKey.js";
import { formatDateKey } from "../utils/date.js";

const TEST_JWT_SECRET = "test-jwt-secret-key-with-at-least-32-chars";

function createInMemoryApp() {
  let idCounter = 1;
  const nextId = (prefix: string) => `${prefix}_${idCounter++}`;

  const users = new Map<string, AuthUserRecord & { apiKeyHash: string | null }>();
  const habits = new Map<string, HabitRecord>();
  const habitLogs = new Map<string, { habitId: string; userId: string; date: Date; completed: boolean }>();
  const tasks = new Map<string, TaskRecord>();
  const weights = new Map<string, WeightLogRecord & { userId: string }>();
  const steps = new Map<string, StepLogRecord & { userId: string }>();

  const getJwtSecret = () => TEST_JWT_SECRET;
  const requireAuth = createJwtAuthMiddleware(getJwtSecret);

  const authDeps: AuthRouterDeps = {
    getJwtSecret,
    cookieSecure: false,
    async findUserByEmail(email) {
      for (const u of users.values()) {
        if (u.email === email) return u;
      }
      return null;
    },
    async findUserById(id) {
      return users.get(id) ?? null;
    },
    async createUser(data) {
      const now = new Date();
      const user: AuthUserRecord & { apiKeyHash: string | null } = {
        id: nextId("user"),
        email: data.email,
        passwordHash: data.passwordHash,
        name: data.name,
        timezone: data.timezone,
        apiKeyHash: null,
        apiKeyPrefix: null,
        weightGoalKg: null,
        stepsGoal: null,
        createdAt: now,
        updatedAt: now,
      };
      users.set(user.id, user);
      return user;
    },
    async updateApiKey(userId, data) {
      const user = users.get(userId);
      if (!user) return;
      user.apiKeyHash = data.apiKeyHash;
      user.apiKeyPrefix = data.apiKeyPrefix;
      user.updatedAt = new Date();
    },
  };

  const habitsDeps: HabitsRouterDeps = {
    requireAuth,
    async listHabitsWithLogs(userId, from, to) {
      const fromKey = formatDateKey(from);
      const toKey = formatDateKey(to);
      return Array.from(habits.values())
        .filter((h) => h.userId === userId && !h.archived)
        .sort((a, b) => a.sortOrder - b.sortOrder)
        .map((h) => ({
          ...h,
          logDates: Array.from(habitLogs.values())
            .filter(
              (l) =>
                l.userId === userId &&
                l.habitId === h.id &&
                l.completed &&
                formatDateKey(l.date) >= fromKey &&
                formatDateKey(l.date) <= toKey
            )
            .map((l) => l.date),
        }));
    },
    async createHabit(userId, data) {
      const now = new Date();
      const existingOrders = Array.from(habits.values())
        .filter((h) => h.userId === userId)
        .map((h) => h.sortOrder);
      const sortOrder = data.sortOrder ?? (existingOrders.length ? Math.max(...existingOrders) + 1 : 0);
      const habit: HabitRecord = {
        id: nextId("habit"),
        userId,
        name: data.name,
        sortOrder,
        archived: false,
        createdAt: now,
        updatedAt: now,
      };
      habits.set(habit.id, habit);
      return habit;
    },
    async updateHabit(userId, habitId, data) {
      const habit = habits.get(habitId);
      if (!habit || habit.userId !== userId) return null;
      if (data.name !== undefined) habit.name = data.name;
      if (data.sortOrder !== undefined) habit.sortOrder = data.sortOrder;
      if (data.archived !== undefined) habit.archived = data.archived;
      habit.updatedAt = new Date();
      return habit;
    },
    async deleteHabit(userId, habitId) {
      const habit = habits.get(habitId);
      if (!habit || habit.userId !== userId) return false;
      habits.delete(habitId);
      return true;
    },
    async setOrToggleHabitLog(userId, habitId, date, completed) {
      const habit = habits.get(habitId);
      if (!habit || habit.userId !== userId) return null;
      const key = `${habitId}_${formatDateKey(date)}`;
      const existing = habitLogs.get(key);
      const nextCompleted = completed ?? !(existing?.completed ?? false);
      habitLogs.set(key, { habitId, userId, date, completed: nextCompleted });
      return { habitId, date, completed: nextCompleted };
    },
  };

  const tasksDeps: TasksRouterDeps = {
    requireAuth,
    async listTasks(userId) {
      return Array.from(tasks.values())
        .filter((t) => t.userId === userId)
        .sort((a, b) => a.sortOrder - b.sortOrder);
    },
    async createTask(userId, data) {
      const now = new Date();
      const existingOrders = Array.from(tasks.values())
        .filter((t) => t.userId === userId)
        .map((t) => t.sortOrder);
      const sortOrder = data.sortOrder ?? (existingOrders.length ? Math.max(...existingOrders) + 1 : 0);
      const task: TaskRecord = {
        id: nextId("task"),
        userId,
        text: data.text,
        sortOrder,
        completed: false,
        completedAt: null,
        createdAt: now,
        updatedAt: now,
      };
      tasks.set(task.id, task);
      return task;
    },
    async reorderTasks(userId, orderedIds) {
      const owned = orderedIds.map((id) => tasks.get(id));
      if (owned.some((t) => !t || t.userId !== userId)) return null;
      orderedIds.forEach((id, index) => {
        const task = tasks.get(id);
        if (task) {
          task.sortOrder = index;
          task.updatedAt = new Date();
        }
      });
      return Array.from(tasks.values())
        .filter((t) => t.userId === userId)
        .sort((a, b) => a.sortOrder - b.sortOrder);
    },
    async updateTask(userId, taskId, data) {
      const task = tasks.get(taskId);
      if (!task || task.userId !== userId) return null;
      if (data.text !== undefined) task.text = data.text;
      if (data.completed !== undefined) task.completed = data.completed;
      if (data.completedAt !== undefined) task.completedAt = data.completedAt;
      task.updatedAt = new Date();
      return task;
    },
    async deleteTask(userId, taskId) {
      const task = tasks.get(taskId);
      if (!task || task.userId !== userId) return false;
      tasks.delete(taskId);
      return true;
    },
  };

  const metricsDeps: MetricsRouterDeps = {
    requireAuth,
    async getMetrics(userId, range) {
      const user = users.get(userId);
      const fromKey = range.from ? formatDateKey(range.from) : null;
      const toKey = range.to ? formatDateKey(range.to) : null;

      const inRange = (d: Date) => {
        const key = formatDateKey(d);
        if (fromKey && key < fromKey) return false;
        if (toKey && key > toKey) return false;
        return true;
      };

      return {
        weights: Array.from(weights.values())
          .filter((w) => w.userId === userId && inRange(w.date))
          .sort((a, b) => a.date.getTime() - b.date.getTime()),
        steps: Array.from(steps.values())
          .filter((s) => s.userId === userId && inRange(s.date))
          .sort((a, b) => a.date.getTime() - b.date.getTime()),
        weightGoalKg: user?.weightGoalKg ?? null,
        stepsGoal: user?.stepsGoal ?? null,
      };
    },
    async upsertWeight(userId, date, weightKg) {
      const key = `${userId}_${formatDateKey(date)}`;
      const existing = weights.get(key);
      const entry: WeightLogRecord & { userId: string } = {
        id: existing?.id ?? nextId("weight"),
        userId,
        date,
        weightKg,
        updatedAt: new Date(),
      };
      weights.set(key, entry);
      return entry;
    },
    async deleteWeight(userId, date) {
      const key = `${userId}_${formatDateKey(date)}`;
      if (!weights.has(key)) return false;
      weights.delete(key);
      return true;
    },
    async upsertSteps(userId, date, stepCount, source) {
      const key = `${userId}_${formatDateKey(date)}`;
      const existing = steps.get(key);
      const entry: StepLogRecord & { userId: string } = {
        id: existing?.id ?? nextId("step"),
        userId,
        date,
        steps: stepCount,
        source,
        updatedAt: new Date(),
      };
      steps.set(key, entry);
      return entry;
    },
    async updateGoals(userId, data) {
      const user = users.get(userId);
      if (!user) throw new Error("Missing user");
      if (data.weightGoalKg !== undefined) user.weightGoalKg = data.weightGoalKg;
      if (data.stepsGoal !== undefined) user.stepsGoal = data.stepsGoal;
      return {
        weightGoalKg: user.weightGoalKg,
        stepsGoal: user.stepsGoal,
      };
    },
  };

  const ingestDeps: IngestRouterDeps = {
    async findUserByApiKeyHash(apiKeyHash) {
      for (const user of users.values()) {
        if (user.apiKeyHash === apiKeyHash) {
          return {
            id: user.id,
            timezone: user.timezone,
            apiKeyHash: user.apiKeyHash,
          };
        }
      }
      return null;
    },
    async upsertStepLog({ userId, date, steps: stepCount, source }) {
      const key = `${userId}_${formatDateKey(date)}`;
      const existing = steps.get(key);
      const entry: StepLogRecord & { userId: string } = {
        id: existing?.id ?? nextId("step"),
        userId,
        date,
        steps: stepCount,
        source,
        updatedAt: new Date(),
      };
      steps.set(key, entry);
      return entry;
    },
  };

  return {
    app: createApp({
      jwtSecret: TEST_JWT_SECRET,
      clientUrl: "http://localhost:5173",
      cookieSecure: false,
      authDeps,
      habitsDeps,
      tasksDeps,
      metricsDeps,
      ingestDeps,
    }),
    users,
  };
}

describe("Auth & API key routes", () => {
  it("supports credentialed Vercel and Capacitor CORS preflights", async () => {
    const origins = [
      "https://blocklog.vercel.app",
      "https://localhost",
      "capacitor://localhost",
    ];
    const app = createApp({ clientUrl: origins.join(",") });

    for (const origin of origins) {
      const res = await request(app)
        .options("/api/ingest/screentime")
        .set("Origin", origin)
        .set("Access-Control-Request-Method", "POST")
        .set("Access-Control-Request-Headers", "content-type,x-api-key");

      expect(res.status).toBe(204);
      expect(res.headers["access-control-allow-origin"]).toBe(origin);
      expect(res.headers["access-control-allow-credentials"]).toBe("true");
      expect(res.headers["access-control-allow-headers"]).toContain("x-api-key");
    }
  });

  it("requires authentication for weekly insights", async () => {
    const res = await request(createApp()).get("/api/insights/weekly");

    expect(res.status).toBe(401);
    expect(res.body.error).toBe("Authentication required");
  });

  it("requires authentication for full data export", async () => {
    const res = await request(createApp()).get("/api/export");

    expect(res.status).toBe(401);
    expect(res.body.error).toBe("Authentication required");
  });

  it("registers, fetches /me, logs out, and rejects unauthenticated access", async () => {
    const { app } = createInMemoryApp();
    const agent = request.agent(app);

    const unauthMe = await agent.get("/api/auth/me");
    expect(unauthMe.status).toBe(401);

    const reg = await agent.post("/api/auth/register").send({
      email: "Paras@Example.com",
      password: "strong-password-123",
    });
    expect(reg.status).toBe(201);
    expect(reg.body.user.email).toBe("paras@example.com");
    expect(reg.body.user.timezone).toBe("Asia/Kolkata");
    expect(reg.body.user.passwordHash).toBeUndefined();
    expect(reg.body.user.apiKeyHash).toBeUndefined();
    expect(reg.headers["set-cookie"]?.[0]).toContain("HttpOnly");
    expect(reg.headers["set-cookie"]?.[0]).toContain("SameSite=Lax");

    const dup = await request(app).post("/api/auth/register").send({
      email: "paras@example.com",
      password: "another-password-123",
    });
    expect(dup.status).toBe(409);

    const me = await agent.get("/api/auth/me");
    expect(me.status).toBe(200);
    expect(me.body.user.email).toBe("paras@example.com");
    expect(me.body.user.apiKeyPrefix).toBeNull();

    const logout = await agent.post("/api/auth/logout");
    expect(logout.status).toBe(200);

    const meAfterLogout = await agent.get("/api/auth/me");
    expect(meAfterLogout.status).toBe(401);
  });

  it("logs in with valid credentials and rejects wrong passwords", async () => {
    const { app } = createInMemoryApp();
    await request(app).post("/api/auth/register").send({
      email: "login@example.com",
      password: "correct-horse-battery",
    });

    const bad = await request(app).post("/api/auth/login").send({
      email: "login@example.com",
      password: "wrong-password",
    });
    expect(bad.status).toBe(401);

    const good = await request(app).post("/api/auth/login").send({
      email: "login@example.com",
      password: "correct-horse-battery",
    });
    expect(good.status).toBe(200);
    expect(good.body.user.email).toBe("login@example.com");
    expect(good.headers["set-cookie"]?.[0]).toContain("blocklog_token=");
  });

  it("rotates the MacroDroid API key, stores only its hash + prefix, and authenticates ingest", async () => {
    const { app, users } = createInMemoryApp();
    const agent = request.agent(app);

    const reg = await agent.post("/api/auth/register").send({
      email: "macro@example.com",
      password: "macro-password-123",
    });
    const userId: string = reg.body.user.id;

    const first = await agent.post("/api/auth/api-key");
    expect(first.status).toBe(200);
    expect(first.body.apiKey).toMatch(/^[0-9a-f]{48}$/);
    expect(first.body.apiKeyPrefix).toBe(first.body.apiKey.slice(0, 8));

    const stored = users.get(userId);
    expect(stored?.apiKeyHash).toBe(hashApiKey(first.body.apiKey));
    expect(stored?.apiKeyHash).not.toBe(first.body.apiKey);

    const me = await agent.get("/api/auth/me");
    expect(me.body.user.apiKeyPrefix).toBe(first.body.apiKeyPrefix);
    expect(me.body.user.apiKeyHash).toBeUndefined();

    // Verify rotated key works immediately on POST /api/ingest/steps
    const ingestOk = await request(app)
      .post("/api/ingest/steps")
      .set("x-api-key", first.body.apiKey)
      .send({ steps: 12345, date: "2026-12-21" });
    expect(ingestOk.status).toBe(200);
    expect(ingestOk.body.steps).toBe(12345);

    // Rotate again: old key must be rejected
    const second = await agent.post("/api/auth/api-key");
    expect(second.body.apiKey).not.toBe(first.body.apiKey);

    const oldRejected = await request(app)
      .post("/api/ingest/steps")
      .set("x-api-key", first.body.apiKey)
      .send({ steps: 1000, date: "2026-12-21" });
    expect(oldRejected.status).toBe(401);
  });
});

describe("Authenticated CRUD routes", () => {
  async function registerAgent(app: ReturnType<typeof createInMemoryApp>["app"], email: string) {
    const agent = request.agent(app);
    await agent.post("/api/auth/register").send({
      email,
      password: "secure-password-123",
    });
    return agent;
  }

  it("supports habit CRUD, log toggling, and enforces user ownership", async () => {
    const { app } = createInMemoryApp();
    const alice = await registerAgent(app, "alice@example.com");
    const bob = await registerAgent(app, "bob@example.com");

    expect((await request(app).get("/api/habits")).status).toBe(401);

    const created = await alice.post("/api/habits").send({ name: "Workout" });
    expect(created.status).toBe(201);
    const habitId: string = created.body.habit.id;

    // Toggle on (no body)
    const toggleOn = await alice.put(`/api/habits/${habitId}/logs/2026-12-20`).send({});
    expect(toggleOn.status).toBe(200);
    expect(toggleOn.body).toEqual({ habitId, date: "2026-12-20", completed: true });

    // Explicit completed: true on another date
    const setOn = await alice
      .put(`/api/habits/${habitId}/logs/2026-12-21`)
      .send({ completed: true });
    expect(setOn.status).toBe(200);

    // Toggle off
    const toggleOff = await alice.put(`/api/habits/${habitId}/logs/2026-12-20`).send({});
    expect(toggleOff.body.completed).toBe(false);

    // Fetch range
    const list = await alice.get("/api/habits?from=2026-12-01&to=2026-12-31");
    expect(list.status).toBe(200);
    expect(list.body.habits).toHaveLength(1);
    expect(list.body.habits[0].logs).toEqual(["2026-12-21"]);

    // Bob cannot update or delete Alice's habit
    expect((await bob.patch(`/api/habits/${habitId}`).send({ name: "Stolen" })).status).toBe(404);
    expect((await bob.delete(`/api/habits/${habitId}`)).status).toBe(404);

    // Rename & archive hides from active GET
    const renamed = await alice.patch(`/api/habits/${habitId}`).send({ name: "Gym", sortOrder: 2 });
    expect(renamed.status).toBe(200);
    expect(renamed.body.habit.name).toBe("Gym");

    await alice.patch(`/api/habits/${habitId}`).send({ archived: true });
    const afterArchive = await alice.get("/api/habits?from=2026-12-01&to=2026-12-31");
    expect(afterArchive.body.habits).toHaveLength(0);

    const del = await alice.delete(`/api/habits/${habitId}`);
    expect(del.status).toBe(200);
  });

  it("supports task CRUD, reorder transaction, and completedAt toggling", async () => {
    const { app } = createInMemoryApp();
    const alice = await registerAgent(app, "tasks@example.com");

    const t1 = (await alice.post("/api/tasks").send({ text: "First" })).body.task;
    const t2 = (await alice.post("/api/tasks").send({ text: "Second" })).body.task;
    const t3 = (await alice.post("/api/tasks").send({ text: "Third" })).body.task;

    const reordered = await alice
      .patch("/api/tasks/reorder")
      .send({ orderedIds: [t3.id, t1.id, t2.id] });
    expect(reordered.status).toBe(200);
    expect(reordered.body.tasks.map((t: { text: string }) => t.text)).toEqual([
      "Third",
      "First",
      "Second",
    ]);

    // Reject duplicate IDs
    const badReorder = await alice
      .patch("/api/tasks/reorder")
      .send({ orderedIds: [t1.id, t1.id] });
    expect(badReorder.status).toBe(400);

    // Complete sets completedAt, uncomplete clears it
    const completed = await alice.patch(`/api/tasks/${t1.id}`).send({ completed: true });
    expect(completed.status).toBe(200);
    expect(completed.body.task.completed).toBe(true);
    expect(typeof completed.body.task.completedAt).toBe("string");

    const uncompleted = await alice.patch(`/api/tasks/${t1.id}`).send({ completed: false });
    expect(uncompleted.body.task.completed).toBe(false);
    expect(uncompleted.body.task.completedAt).toBeNull();

    const del = await alice.delete(`/api/tasks/${t2.id}`);
    expect(del.status).toBe(200);

    const list = await alice.get("/api/tasks");
    expect(list.body.tasks).toHaveLength(2);
  });

  it("supports metrics weights, steps, and nullable goals", async () => {
    const { app } = createInMemoryApp();
    const alice = await registerAgent(app, "metrics@example.com");

    const w = await alice.put("/api/metrics/weights/2026-12-20").send({ weightKg: 66.7 });
    expect(w.status).toBe(200);
    expect(w.body.weight.weightKg).toBe(66.7);

    const s = await alice.put("/api/metrics/steps/2026-12-20").send({ steps: 14500 });
    expect(s.status).toBe(200);
    expect(s.body.step.source).toBe("manual");

    const goals = await alice
      .patch("/api/metrics/goals")
      .send({ weightGoalKg: 72, stepsGoal: 15000 });
    expect(goals.status).toBe(200);
    expect(goals.body).toEqual({ weightGoalKg: 72, stepsGoal: 15000 });

    const fetched = await alice.get("/api/metrics?from=2026-12-01&to=2026-12-31");
    expect(fetched.status).toBe(200);
    expect(fetched.body.weights).toHaveLength(1);
    expect(fetched.body.steps).toHaveLength(1);
    expect(fetched.body.weightGoalKg).toBe(72);
    expect(fetched.body.stepsGoal).toBe(15000);

    const cleared = await alice.patch("/api/metrics/goals").send({ weightGoalKg: null });
    expect(cleared.status).toBe(200);
    expect(cleared.body).toEqual({ weightGoalKg: null, stepsGoal: 15000 });

    const delW = await alice.delete("/api/metrics/weights/2026-12-20");
    expect(delW.status).toBe(200);
    const delMissing = await alice.delete("/api/metrics/weights/2026-12-20");
    expect(delMissing.status).toBe(404);
  });
});
