// T-019: `pnpm dev` now starts the app as well (CR-004), and serves the
// app's /config.json as the App Worker does.
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = join(import.meta.dirname, "../../..");

describe("pnpm dev", () => {
  it("AC-F001-1 the root pnpm dev runs the app's dev server with the API and the fakes", () => {
    const dry = spawnSync("pnpm", ["exec", "turbo", "run", "dev", "--dry=json"], {
      cwd: ROOT,
      encoding: "utf8",
      env: { ...process.env, TURBO_TELEMETRY_DISABLED: "1" },
    });
    expect(dry.status, dry.stderr).toBe(0);
    const plan = JSON.parse(dry.stdout) as { tasks: { taskId: string; command: string }[] };
    const tasks = new Map(plan.tasks.map((task) => [task.taskId, task.command]));
    expect(tasks.get("@ce/app#dev")).toBe("vite");
    expect([...tasks.keys()]).toEqual(expect.arrayContaining(["@ce/api#dev", "@ce/testing#dev"]));
  });
});
