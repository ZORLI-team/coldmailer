// CR-185: the task job's read across workspaces, on its own partial index.
import { describe, expect, it } from "vitest";
import { createTaskReader } from "../src/index.ts";
import { stubD1 } from "./stub-d1.ts";

describe("createTaskReader(env.DB)", () => {
  it("CR-185 only reads, and is frozen", () => {
    const reader = createTaskReader(stubD1().d1);
    expect(Object.keys(reader)).toEqual(["due", "unattended"]);
    expect(Object.isFrozen(reader)).toBe(true);
  });
});
