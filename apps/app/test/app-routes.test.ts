// CR-207: the screens' addresses live in `@ce/core/app-routes`, which the
// API also puts in notifications and answers, so each must open a screen.
import { APP_ROUTES } from "@ce/core/app-routes";
import { describe, expect, it } from "vitest";
import tree from "../src/route-tree.gen.ts?raw";

describe("the app's addresses", () => {
  it.each(Object.values(APP_ROUTES))("AC-F015-5 %s has a screen", (route) => {
    const byTo = /interface FileRoutesByTo \{([^}]*)\}/.exec(tree)?.[1] ?? "";
    expect(byTo).toContain(`"${route}": typeof`);
  });
});
