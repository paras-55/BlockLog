import { createRequire } from "node:module";
import { describe, expect, it, vi } from "vitest";
import PrimaryNavigation from "../../../client/src/components/PrimaryNavigation";
import {
  getAppViewHref,
  parseAppView,
} from "../../../client/src/lib/appNavigation";
import { clearUserQueryCache } from "../../../client/src/lib/queryCache";

const clientRequire = createRequire(
  new URL("../../../client/package.json", import.meta.url)
);
const { createElement } = clientRequire("react");
const { QueryClient } = clientRequire("@tanstack/react-query");
const { renderToStaticMarkup } = clientRequire("react-dom/server");

describe("app navigation", () => {
  it("parses supported hash routes and rejects unknown routes", () => {
    expect(parseAppView("#/dashboard")).toBe("dashboard");
    expect(parseAppView("#/insights?range=30")).toBe("insights");
    expect(parseAppView("#assistant")).toBe("assistant");
    expect(parseAppView("")).toBeNull();
    expect(parseAppView("#/unknown")).toBeNull();
    expect(getAppViewHref("assistant")).toBe("#/assistant");
  });

  it("renders direct hash links with the active view announced", () => {
    const html = renderToStaticMarkup(
      createElement(PrimaryNavigation, {
        activeView: "insights",
        className: "primary-nav-desktop",
      })
    );

    expect(html).toContain('href="#/dashboard"');
    expect(html).toContain('href="#/insights"');
    expect(html).toContain('href="#/assistant"');
    expect(html).toContain('aria-current="page"');
    expect(html).toContain("AI Assistant");
  });
});

describe("account query-cache boundary", () => {
  it("clears private cached queries while retaining the current-user query", () => {
    const localStorageRemove = vi.fn();
    vi.stubGlobal("window", { localStorage: { removeItem: localStorageRemove } });
    const queryClient = new QueryClient();
    queryClient.setQueryData(["me"], { id: "user-a" });
    queryClient.setQueryData(["tasks"], [{ id: "task-a" }]);

    try {
      clearUserQueryCache(queryClient);

      expect(queryClient.getQueryData(["me"])).toEqual({ id: "user-a" });
      expect(queryClient.getQueryData(["tasks"])).toBeUndefined();
      expect(localStorageRemove).toHaveBeenCalledWith("blocklog_query_cache_v1");
    } finally {
      queryClient.clear();
      vi.unstubAllGlobals();
    }
  });
});
