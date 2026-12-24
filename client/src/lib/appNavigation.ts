export const APP_VIEWS = ["dashboard", "insights", "assistant"] as const;

export type AppView = (typeof APP_VIEWS)[number];

export function parseAppView(hash: string): AppView | null {
  const route = hash.replace(/^#\/?/, "").split(/[?#]/, 1)[0];
  return APP_VIEWS.find((view) => view === route) ?? null;
}

export function getAppViewHref(view: AppView): string {
  return `#/${view}`;
}
