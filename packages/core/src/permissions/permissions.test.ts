import { describe, expect, it } from "vitest";
import { INSTANCE_PERMISSIONS, WORKSPACE_PERMISSIONS } from "./index.ts";

describe("@ce/core/permissions", () => {
  it("names each permission once, as a dotted key", () => {
    const keys = [...WORKSPACE_PERMISSIONS, ...INSTANCE_PERMISSIONS];
    expect(new Set(keys).size).toBe(keys.length);
    for (const key of keys) expect(key).toMatch(/^[a-z_]+\.[a-z_]+$/);
  });

  it("only instance permissions start with instance_, which no workspace role may hold", () => {
    for (const key of WORKSPACE_PERMISSIONS) expect(key).not.toMatch(/^instance_/);
    for (const key of INSTANCE_PERMISSIONS) expect(key).toMatch(/^instance_/);
  });
});
