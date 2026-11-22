import { AppError } from "@ce/core/errors";
import { describe, expect, it } from "vitest";
import { parseSeedArgs } from "./args.ts";

describe("parseSeedArgs", () => {
  it("T-071 takes no arguments: the local database pnpm dev uses", () => {
    expect(parseSeedArgs([])).toEqual({});
  });

  it("T-071 takes another local state folder with --persist-to", () => {
    expect(parseSeedArgs(["--persist-to", "/tmp/state"])).toEqual({ persistTo: "/tmp/state" });
    expect(parseSeedArgs(["--persist-to=/tmp/state"])).toEqual({ persistTo: "/tmp/state" });
  });

  it.each([
    ["--remote"],
    ["--preview"],
    ["--env", "staging"],
    ["--env=production"],
    ["-e", "x"],
    ["--config", "other.jsonc"],
  ])("T-071 refuses to run against a remote database: %s", (...argv) => {
    expect(() => parseSeedArgs(argv)).toThrow(/only the local database.*remote database/);
  });

  it("T-071 refuses an unknown flag and a missing folder", () => {
    expect(() => parseSeedArgs(["--yes"])).toThrow(AppError);
    expect(() => parseSeedArgs(["--persist-to"])).toThrow(/needs a folder/);
    expect(() => parseSeedArgs(["--persist-to", "--remote"])).toThrow(/needs a folder/);
  });
});
