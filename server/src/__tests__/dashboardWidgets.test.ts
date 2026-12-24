import { createRequire } from "node:module";
import type { RequestHandler } from "express";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { WidgetCustomizationDialog } from "../../../client/src/components/DashboardWidgets";
import { clearUserQueryCache } from "../../../client/src/lib/queryCache";
import { createApp } from "../app.js";
import type { DashboardWidgetId } from "../routes/dashboardWidgets.js";

const clientRequire = createRequire(
  new URL("../../../client/package.json", import.meta.url)
);
const { createElement } = clientRequire("react");
const { QueryClient } = clientRequire("@tanstack/react-query");
const { renderToStaticMarkup } = clientRequire("react-dom/server");

const DEFAULT_WIDGETS: DashboardWidgetId[] = [
  "habits",
  "steps",
  "weight",
  "screenTime",
  "tasks",
];

function createTestApp() {
  const savedWidgets = new Map<string, DashboardWidgetId[]>([
    ["user_test_1", [...DEFAULT_WIDGETS]],
    ["user_test_2", ["tasks"]],
  ]);
  const getWidgets = vi.fn(async (userId: string) =>
    savedWidgets.has(userId) ? [...savedWidgets.get(userId)!] : null
  );
  const saveWidgets = vi.fn(
    async (userId: string, widgets: DashboardWidgetId[]) => {
      savedWidgets.set(userId, [...widgets]);
      return [...widgets];
    }
  );
  const requireAuth: RequestHandler = (req, _res, next) => {
    const id = req.header("x-test-user-id") ?? "user_test_1";
    req.user = { id, email: `${id}@example.com`, timezone: "UTC" };
    next();
  };
  const app = createApp({
    dashboardWidgetsDeps: {
      requireAuth,
      getWidgets,
      saveWidgets,
    },
  });

  return { app, getWidgets, saveWidgets };
}

describe("dashboard widget preferences", () => {
  it("renders exactly the five widget choices and reflects selected options", () => {
    const html = renderToStaticMarkup(
      createElement(WidgetCustomizationDialog, {
        selected: ["steps", "tasks"],
        onToggle: () => {},
        onMove: () => {},
        onSave: () => {},
        onClose: () => {},
        isSaving: false,
        error: "",
      })
    );

    expect(html).toContain("Habits Tracker Chart");
    expect(html).toContain("Steps Graph");
    expect(html).toContain("Weight Graph");
    expect(html).toContain("Screen Time Graph");
    expect(html).toContain("Task List");
    expect(html.match(/type="checkbox"/g)).toHaveLength(5);
    expect(html.match(/checked=""/g)).toHaveLength(2);
  });

  it("loads defaults and persists an ordered selection for the authenticated user", async () => {
    const { app, getWidgets, saveWidgets } = createTestApp();

    const initial = await request(app).get("/api/dashboard/widgets");
    expect(initial.status).toBe(200);
    expect(initial.body).toEqual({ widgets: DEFAULT_WIDGETS });
    expect(getWidgets).toHaveBeenCalledWith("user_test_1");

    const saved = await request(app)
      .put("/api/dashboard/widgets")
      .send({ widgets: ["tasks", "weight"] });
    expect(saved.status).toBe(200);
    expect(saved.body).toEqual({ widgets: ["tasks", "weight"] });
    expect(saveWidgets).toHaveBeenCalledWith("user_test_1", ["tasks", "weight"]);

    const refreshed = await request(app).get("/api/dashboard/widgets");
    expect(refreshed.body).toEqual({ widgets: ["tasks", "weight"] });
  });

  it("accepts an empty selection and rejects duplicates or unknown widget IDs", async () => {
    const { app, saveWidgets } = createTestApp();

    const empty = await request(app)
      .put("/api/dashboard/widgets")
      .send({ widgets: [] });
    expect(empty.status).toBe(200);
    expect(empty.body).toEqual({ widgets: [] });

    for (const widgets of [
      ["habits", "habits"],
      ["not-a-widget"],
      ["habits", "steps", "weight", "screenTime", "tasks", "habits"],
    ]) {
      const invalid = await request(app)
        .put("/api/dashboard/widgets")
        .send({ widgets });
      expect(invalid.status).toBe(400);
    }

    expect(saveWidgets).toHaveBeenCalledOnce();
  });

  it("keeps widget preferences isolated by authenticated user ID", async () => {
    const { app } = createTestApp();

    await request(app)
      .put("/api/dashboard/widgets")
      .set("x-test-user-id", "user_test_1")
      .send({ widgets: ["weight"] })
      .expect(200);

    const otherUser = await request(app)
      .get("/api/dashboard/widgets")
      .set("x-test-user-id", "user_test_2");
    expect(otherUser.body).toEqual({ widgets: ["tasks"] });
  });

  it("clears private query data when the authenticated account changes", () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(["me"], { id: "user_test_1" });
    queryClient.setQueryData(["tasks"], [{ id: "private-task" }]);
    queryClient.setQueryData(["dashboard-widgets", "user_test_1"], {
      widgets: ["tasks"],
    });

    clearUserQueryCache(queryClient);

    expect(queryClient.getQueryData(["me"])).toEqual({ id: "user_test_1" });
    expect(queryClient.getQueryData(["tasks"])).toBeUndefined();
    expect(queryClient.getQueryData(["dashboard-widgets", "user_test_1"])).toBeUndefined();
    queryClient.clear();
  });

  it("updates selection and ordering without duplicates or out-of-range moves", async () => {
    const {
      moveDashboardWidget,
      updateWidgetSelection,
    } = await import("../../../client/src/lib/dashboardWidgets");
    const selected: DashboardWidgetId[] = ["habits", "steps"];

    expect(updateWidgetSelection(selected, "weight", true)).toEqual([
      "habits",
      "steps",
      "weight",
    ]);
    expect(updateWidgetSelection(selected, "habits", false)).toEqual(["steps"]);
    expect(updateWidgetSelection(selected, "steps", true)).toEqual(selected);
    expect(moveDashboardWidget(selected, "steps", -1)).toEqual(["steps", "habits"]);
    expect(moveDashboardWidget(selected, "habits", -1)).toBe(selected);
  });
});
