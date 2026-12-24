export const DASHBOARD_WIDGET_IDS = [
  "habits",
  "steps",
  "weight",
  "screenTime",
  "tasks",
] as const;

export type DashboardWidgetId = (typeof DASHBOARD_WIDGET_IDS)[number];

export function updateWidgetSelection(
  widgets: DashboardWidgetId[],
  id: DashboardWidgetId,
  selected: boolean
): DashboardWidgetId[] {
  if (selected) return widgets.includes(id) ? widgets : [...widgets, id];
  return widgets.filter((widget) => widget !== id);
}

export function moveDashboardWidget(
  widgets: DashboardWidgetId[],
  id: DashboardWidgetId,
  offset: number
): DashboardWidgetId[] {
  const currentIndex = widgets.indexOf(id);
  const nextIndex = currentIndex + offset;
  if (currentIndex < 0 || nextIndex < 0 || nextIndex >= widgets.length) return widgets;
  const next = [...widgets];
  [next[currentIndex], next[nextIndex]] = [next[nextIndex]!, next[currentIndex]!];
  return next;
}
