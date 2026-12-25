import { describe, expect, it } from "vitest";
import * as kinds from "./index.ts";

describe("@ce/core/kinds", () => {
  it.each(Object.entries(kinds))("%s names each value once and can't be changed", (_name, list) => {
    expect(Object.isFrozen(list)).toBe(true);
    expect(new Set<string>(list).size).toBe(list.length);
    for (const value of list) expect(value).toMatch(/^[a-z_]+$/);
  });
});
