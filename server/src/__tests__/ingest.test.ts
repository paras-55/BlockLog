import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { createApp } from "../app.js";
import type { IngestRouterDeps, UpsertStepLogParams } from "../routes/ingest.js";
import { hashApiKey } from "../utils/apiKey.js";
import { getTodayDateKeyInTimeZone } from "../utils/date.js";

const TEST_API_KEY = "bl_test_macrodroid_secret_key_12345";
const TEST_API_KEY_HASH = hashApiKey(TEST_API_KEY);

function createTestDeps() {
  const findUserByApiKeyHash = vi.fn<IngestRouterDeps["findUserByApiKeyHash"]>(
    async (hash) => {
      if (hash === TEST_API_KEY_HASH) {
        return {
          id: "user_test_1",
          timezone: "Asia/Kolkata",
          apiKeyHash: TEST_API_KEY_HASH,
        };
      }
      return null;
    }
  );

  const upsertStepLog = vi.fn<IngestRouterDeps["upsertStepLog"]>(
    async (params: UpsertStepLogParams) => ({
      id: "step_log_1",
      date: params.date,
      steps: params.steps,
      source: params.source,
      updatedAt: new Date("2026-12-21T12:00:00.000Z"),
    })
  );

  const upsertScreenTimeLog = vi.fn<IngestRouterDeps["upsertScreenTimeLog"]>(
    async (params) => ({
      date: params.date,
      minutes: params.minutes,
    })
  );

  return { findUserByApiKeyHash, upsertStepLog, upsertScreenTimeLog };
}

describe("BlockLog server", () => {
  it("responds ok on GET /api/health", async () => {
    const app = createApp({ ingestDeps: createTestDeps() });
    const res = await request(app).get("/api/health");

    expect(res.status).toBe(200);
    expect(res.body.status).toBe("ok");
    expect(typeof res.body.timestamp).toBe("string");
  });

  it("rejects POST /api/ingest/steps without x-api-key header", async () => {
    const deps = createTestDeps();
    const app = createApp({ ingestDeps: deps });

    const res = await request(app)
      .post("/api/ingest/steps")
      .send({ steps: 10000, date: "2026-12-21" });

    expect(res.status).toBe(401);
    expect(res.body.error).toBe("Missing x-api-key header");
    expect(deps.upsertStepLog).not.toHaveBeenCalled();
  });

  it("rejects POST /api/ingest/steps with an invalid x-api-key header", async () => {
    const deps = createTestDeps();
    const app = createApp({ ingestDeps: deps });

    const res = await request(app)
      .post("/api/ingest/steps")
      .set("x-api-key", "wrong-key")
      .send({ steps: 10000, date: "2026-12-21" });

    expect(res.status).toBe(401);
    expect(res.body.error).toBe("Invalid API key");
    expect(deps.upsertStepLog).not.toHaveBeenCalled();
  });

  it("rejects invalid payloads on POST /api/ingest/steps", async () => {
    const deps = createTestDeps();
    const app = createApp({ ingestDeps: deps });

    const invalidBodies = [
      {},
      { steps: -5 },
      { steps: 12.5 },
      { steps: 200001 },
      { steps: "" },
      { steps: null },
      { steps: 5000, date: "2026-02-31" },
      { steps: 5000, date: "21-12-2026" },
    ];

    for (const body of invalidBodies) {
      const res = await request(app)
        .post("/api/ingest/steps")
        .set("x-api-key", TEST_API_KEY)
        .send(body);

      expect(res.status).toBe(400);
      expect(res.body.error).toBe("Validation failed");
    }

    expect(deps.upsertStepLog).not.toHaveBeenCalled();
  });

  it("upserts numeric steps with an explicit date", async () => {
    const deps = createTestDeps();
    const app = createApp({ ingestDeps: deps });

    const res = await request(app)
      .post("/api/ingest/steps")
      .set("x-api-key", TEST_API_KEY)
      .send({ steps: 15432, date: "2026-12-20" });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      id: "step_log_1",
      date: "2026-12-20",
      steps: 15432,
      source: "macrodroid",
      updatedAt: "2026-12-21T12:00:00.000Z",
    });
    expect(deps.upsertStepLog).toHaveBeenCalledOnce();
    expect(deps.upsertStepLog).toHaveBeenCalledWith({
      userId: "user_test_1",
      date: new Date("2026-12-20T00:00:00.000Z"),
      steps: 15432,
      source: "macrodroid",
    });
  });

  it("coerces stringified steps from MacroDroid and defaults date in user timezone", async () => {
    const deps = createTestDeps();
    const app = createApp({ ingestDeps: deps });
    const expectedToday = getTodayDateKeyInTimeZone("Asia/Kolkata");

    const res = await request(app)
      .post("/api/ingest/steps")
      .set("x-api-key", TEST_API_KEY)
      .send({ steps: "8421" });

    expect(res.status).toBe(200);
    expect(res.body.date).toBe(expectedToday);
    expect(res.body.steps).toBe(8421);
    expect(res.body.source).toBe("macrodroid");
  });

  it("preserves an explicit screen-time date key from MacroDroid", async () => {
    const deps = createTestDeps();
    const app = createApp({ ingestDeps: deps });

    const res = await request(app)
      .post("/api/ingest/screentime")
      .set("x-api-key", TEST_API_KEY)
      .send({ date: "2026-12-21", minutes: "143" });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ date: "2026-12-21", minutes: 143 });
    expect(deps.upsertScreenTimeLog).toHaveBeenCalledWith({
      userId: "user_test_1",
      date: new Date("2026-12-21T00:00:00.000Z"),
      minutes: 143,
    });
  });

  it("rejects invalid screen-time date keys and minute values", async () => {
    const deps = createTestDeps();
    const app = createApp({ ingestDeps: deps });

    for (const body of [
      { date: "2026-02-31", minutes: 120 },
      { date: "2026-12-21", minutes: 12.5 },
      { date: "2026-12-21", minutes: 1441 },
    ]) {
      const res = await request(app)
        .post("/api/ingest/screentime")
        .set("x-api-key", TEST_API_KEY)
        .send(body);
      expect(res.status).toBe(400);
      expect(res.body.error).toBe("Validation failed");
    }

    expect(deps.upsertScreenTimeLog).not.toHaveBeenCalled();
  });

  it("returns 400 for malformed JSON bodies", async () => {
    const app = createApp({ ingestDeps: createTestDeps() });

    const res = await request(app)
      .post("/api/ingest/steps")
      .set("x-api-key", TEST_API_KEY)
      .set("Content-Type", "application/json")
      .send("{not-valid-json");

    expect(res.status).toBe(400);
    expect(res.body.error).toBe("Invalid JSON payload");
  });

  it("returns 404 for unknown routes", async () => {
    const app = createApp({ ingestDeps: createTestDeps() });

    const res = await request(app).get("/api/does-not-exist");

    expect(res.status).toBe(404);
    expect(res.body.error).toContain("Route not found");
  });
});
