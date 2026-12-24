import { Router, type RequestHandler } from "express";
import { z } from "zod";
import { HttpError } from "../middleware/errorHandler.js";

export const DASHBOARD_WIDGET_IDS = [
  "habits",
  "steps",
  "weight",
  "screenTime",
  "tasks",
] as const;

export type DashboardWidgetId = (typeof DASHBOARD_WIDGET_IDS)[number];

export const dashboardWidgetSelectionSchema = z
  .array(z.enum(DASHBOARD_WIDGET_IDS))
  .max(DASHBOARD_WIDGET_IDS.length)
  .refine((widgets) => new Set(widgets).size === widgets.length, {
    message: "Widget selections must be unique",
  });

const updateWidgetsSchema = z.object({
  widgets: dashboardWidgetSelectionSchema,
});

export interface DashboardWidgetsRouterDeps {
  requireAuth: RequestHandler;
  getWidgets: (userId: string) => Promise<DashboardWidgetId[] | null>;
  saveWidgets: (
    userId: string,
    widgets: DashboardWidgetId[]
  ) => Promise<DashboardWidgetId[]>;
}

export function createDashboardWidgetsRouter(
  deps: DashboardWidgetsRouterDeps
): Router {
  const router = Router();
  router.use(deps.requireAuth);

  router.get("/", async (req, res) => {
    const user = req.user;
    if (!user) throw new HttpError(401, "Authentication required");

    const widgets = await deps.getWidgets(user.id);
    if (!widgets) throw new HttpError(404, "User not found");

    res.status(200).json({ widgets });
  });

  router.put("/", async (req, res) => {
    const user = req.user;
    if (!user) throw new HttpError(401, "Authentication required");

    const { widgets } = updateWidgetsSchema.parse(req.body);
    const saved = await deps.saveWidgets(user.id, widgets);

    res.status(200).json({ widgets: saved });
  });

  return router;
}
