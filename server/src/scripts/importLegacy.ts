import "dotenv/config";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { Prisma } from "@prisma/client";
import bcrypt from "bcrypt";
import { z } from "zod";
import { prisma } from "../db/prisma.js";
import { generateApiKey } from "../utils/apiKey.js";
import { isValidIsoDateKey, parseIsoDateKey } from "../utils/date.js";

const BCRYPT_ROUNDS = 10;

const legacyHabitSchema = z.union([
  z.string().trim().min(1),
  z.object({
    id: z.string().trim().min(1).optional(),
    name: z.string().trim().min(1),
  }),
]);

const legacyTaskSchema = z.union([
  z.string().trim().min(1),
  z.object({
    id: z.string().trim().min(1).optional(),
    text: z.string().trim().min(1).optional(),
    label: z.string().trim().min(1).optional(),
  }),
]);

const legacyDataSchema = z.object({
  habits: z.array(legacyHabitSchema).default([]),
  history: z.record(z.string(), z.array(z.string())).default({}),
  tasks: z.array(legacyTaskSchema).default([]),
  weights: z.record(z.string(), z.number().finite()).default({}),
  steps: z.record(z.string(), z.number().finite()).default({}),
  weightGoal: z.number().finite().nullable().optional(),
  targetWeight: z.number().finite().nullable().optional(),
  stepsGoal: z.number().finite().nullable().optional(),
  targetSteps: z.number().finite().nullable().optional(),
});

interface CliArgs {
  file: string;
  email: string;
  password: string;
  generateApiKey: boolean;
}

function parseArgs(argv: string[]): CliArgs {
  let file = "";
  let email = "";
  let password = "";
  let shouldGenerateApiKey = false;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--file") {
      file = argv[++i] ?? "";
    } else if (arg === "--email") {
      email = (argv[++i] ?? "").trim().toLowerCase();
    } else if (arg === "--password") {
      password = argv[++i] ?? "";
    } else if (arg === "--generate-api-key") {
      shouldGenerateApiKey = true;
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }

  if (!file || !email || !password) {
    throw new Error(
      "Usage: npx tsx src/scripts/importLegacy.ts --file <path> --email <email> --password <password> [--generate-api-key]"
    );
  }
  if (password.length < 8) {
    throw new Error("Password must be at least 8 characters long.");
  }

  return { file, email, password, generateApiKey: shouldGenerateApiKey };
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  const absolutePath = resolve(process.cwd(), args.file);
  const rawJson = await readFile(absolutePath, "utf8");
  const parsed = legacyDataSchema.parse(JSON.parse(rawJson));

  const weightGoalRaw =
    parsed.weightGoal !== undefined ? parsed.weightGoal : parsed.targetWeight;
  const stepsGoalRaw =
    parsed.stepsGoal !== undefined ? parsed.stepsGoal : parsed.targetSteps;

  const weightGoalKg =
    weightGoalRaw === undefined
      ? undefined
      : weightGoalRaw === null
        ? null
        : new Prisma.Decimal(Number(weightGoalRaw.toFixed(2)));
  const stepsGoal =
    stepsGoalRaw === undefined
      ? undefined
      : stepsGoalRaw === null
        ? null
        : Math.round(stepsGoalRaw);

  const passwordHash = await bcrypt.hash(args.password, BCRYPT_ROUNDS);
  const generatedKey = args.generateApiKey ? generateApiKey() : null;

  const userUpdateData: Prisma.UserUpdateInput = {
    passwordHash,
    timezone: "Asia/Kolkata",
  };
  if (weightGoalKg !== undefined) userUpdateData.weightGoalKg = weightGoalKg;
  if (stepsGoal !== undefined) userUpdateData.stepsGoal = stepsGoal;
  if (generatedKey) {
    userUpdateData.apiKeyHash = generatedKey.hash;
    userUpdateData.apiKeyPrefix = generatedKey.prefix;
  }

  const userCreateData: Prisma.UserCreateInput = {
    email: args.email,
    passwordHash,
    timezone: "Asia/Kolkata",
    weightGoalKg: weightGoalKg ?? null,
    stepsGoal: stepsGoal ?? null,
  };
  if (generatedKey) {
    userCreateData.apiKeyHash = generatedKey.hash;
    userCreateData.apiKeyPrefix = generatedKey.prefix;
  }

  const user = await prisma.user.upsert({
    where: { email: args.email },
    create: userCreateData,
    update: userUpdateData,
    select: { id: true, email: true, timezone: true },
  });

  // 1. Habits (idempotent by userId + name)
  const existingHabits = await prisma.habit.findMany({
    where: { userId: user.id },
    select: { id: true, name: true },
  });
  const habitByName = new Map(existingHabits.map((h) => [h.name, h.id]));
  const legacyHabitIdToDbId = new Map<string, string>();
  let habitsCreated = 0;
  let habitsUpdated = 0;

  for (let i = 0; i < parsed.habits.length; i++) {
    const rawHabit = parsed.habits[i];
    if (!rawHabit) continue;

    const name = (typeof rawHabit === "string" ? rawHabit : rawHabit.name).slice(0, 48);
    const legacyId =
      typeof rawHabit === "string"
        ? `h_${i}_${rawHabit.toLowerCase().replace(/\W+/g, "")}`
        : rawHabit.id ?? name;

    const existingId = habitByName.get(name);
    if (existingId) {
      await prisma.habit.update({
        where: { id: existingId },
        data: { sortOrder: i, archived: false },
      });
      legacyHabitIdToDbId.set(legacyId, existingId);
      habitsUpdated++;
    } else {
      const created = await prisma.habit.create({
        data: { userId: user.id, name, sortOrder: i, archived: false },
        select: { id: true },
      });
      habitByName.set(name, created.id);
      legacyHabitIdToDbId.set(legacyId, created.id);
      habitsCreated++;
    }
  }

  // 2. Habit logs (idempotent by habitId + date)
  let habitLogsUpserted = 0;
  let habitLogsSkipped = 0;
  for (const [dateKey, legacyIds] of Object.entries(parsed.history)) {
    if (!isValidIsoDateKey(dateKey)) {
      habitLogsSkipped += legacyIds.length;
      continue;
    }
    const date = parseIsoDateKey(dateKey);
    const uniqueLegacyIds = new Set(legacyIds);
    for (const legacyId of uniqueLegacyIds) {
      const dbHabitId = legacyHabitIdToDbId.get(legacyId);
      if (!dbHabitId) {
        habitLogsSkipped++;
        continue;
      }
      await prisma.habitLog.upsert({
        where: { habitId_date: { habitId: dbHabitId, date } },
        create: { userId: user.id, habitId: dbHabitId, date, completed: true },
        update: { completed: true },
      });
      habitLogsUpserted++;
    }
  }

  // 3. Tasks (idempotent by userId + text, preserving order)
  const existingTasks = await prisma.task.findMany({
    where: { userId: user.id },
    select: { id: true, text: true },
  });
  const availableTaskIdsByText = new Map<string, string[]>();
  for (const t of existingTasks) {
    const list = availableTaskIdsByText.get(t.text) ?? [];
    list.push(t.id);
    availableTaskIdsByText.set(t.text, list);
  }
  let tasksCreated = 0;
  let tasksUpdated = 0;

  for (let i = 0; i < parsed.tasks.length; i++) {
    const rawTask = parsed.tasks[i];
    if (!rawTask) continue;

    const rawText =
      typeof rawTask === "string"
        ? rawTask
        : (rawTask.text ?? rawTask.label ?? "").trim();
    if (!rawText) continue;
    const text = rawText.slice(0, 120);

    const queue = availableTaskIdsByText.get(text);
    const existingId = queue?.shift();
    if (existingId) {
      await prisma.task.update({
        where: { id: existingId },
        data: { sortOrder: i },
      });
      tasksUpdated++;
    } else {
      await prisma.task.create({
        data: { userId: user.id, text, sortOrder: i, completed: false },
      });
      tasksCreated++;
    }
  }

  // 4. Weight logs (idempotent by userId + date)
  let weightsUpserted = 0;
  let weightsSkipped = 0;
  for (const [dateKey, value] of Object.entries(parsed.weights)) {
    if (!isValidIsoDateKey(dateKey) || value < 20 || value > 300) {
      weightsSkipped++;
      continue;
    }
    const date = parseIsoDateKey(dateKey);
    const weightKg = new Prisma.Decimal(Number(value.toFixed(2)));
    await prisma.weightLog.upsert({
      where: { userId_date: { userId: user.id, date } },
      create: { userId: user.id, date, weightKg },
      update: { weightKg },
    });
    weightsUpserted++;
  }

  // 5. Step logs (idempotent by userId + date)
  let stepsUpserted = 0;
  let stepsSkipped = 0;
  for (const [dateKey, value] of Object.entries(parsed.steps)) {
    const steps = Math.round(value);
    if (!isValidIsoDateKey(dateKey) || steps < 0 || steps > 200_000) {
      stepsSkipped++;
      continue;
    }
    const date = parseIsoDateKey(dateKey);
    await prisma.stepLog.upsert({
      where: { userId_date: { userId: user.id, date } },
      create: { userId: user.id, date, steps, source: "manual" },
      update: { steps },
    });
    stepsUpserted++;
  }

  console.log("BlockLog legacy import complete:");
  console.log(`  User:         ${user.email} (${user.timezone})`);
  console.log(`  Goals:        weightGoalKg=${weightGoalKg?.toString() ?? "unchanged/null"}, stepsGoal=${stepsGoal ?? "unchanged/null"}`);
  console.log(`  Habits:       ${habitsCreated} created, ${habitsUpdated} updated`);
  console.log(`  Habit logs:   ${habitLogsUpserted} upserted, ${habitLogsSkipped} skipped`);
  console.log(`  Tasks:        ${tasksCreated} created, ${tasksUpdated} updated`);
  console.log(`  Weight logs:  ${weightsUpserted} upserted, ${weightsSkipped} skipped`);
  console.log(`  Step logs:    ${stepsUpserted} upserted, ${stepsSkipped} skipped`);

  if (generatedKey) {
    console.log("");
    console.log("Generated MacroDroid API key (save this now; it will not be shown again):");
    console.log(`  prefix: ${generatedKey.prefix}`);
    console.log(`  x-api-key: ${generatedKey.rawKey}`);
  }
}

main()
  .catch((err: unknown) => {
    console.error("Legacy import failed:", err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
