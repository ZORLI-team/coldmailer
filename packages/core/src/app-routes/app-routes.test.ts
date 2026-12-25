import { describe, expect, it } from "vitest";
import { APP_ROUTES, routeOf } from "./index.ts";

describe("@ce/core/app-routes", () => {
  it("names each screen once", () => {
    const routes = Object.values(APP_ROUTES);
    expect(new Set(routes).size).toBe(routes.length);
  });

  it("puts the item's id in the address", () => {
    expect(routeOf(APP_ROUTES.campaign, "cmp_1")).toBe("/campaigns/cmp_1");
    expect(routeOf(APP_ROUTES.taskRule, "trl_1")).toBe("/settings/task-rules/trl_1");
  });
});
