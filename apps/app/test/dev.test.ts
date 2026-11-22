// T-019: `pnpm dev` now starts the app as well (CR-004), and serves the
// app's /config.json as the App Worker does.
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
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

  it("AC-F001-1 D-024 pnpm dev migrates a local database and runs the API's dev environment, which needs no variable but its fake MASTER_KEY", () => {
    const root = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")) as {
      scripts: Record<string, string>;
    };
    const dev = root.scripts["dev"] ?? "";
    expect(dev).toMatch(/wrangler d1 migrations apply DB --local --env dev && /);
    expect(dev).toContain("CLOUDFLARE_ENV=dev turbo run dev");
    expect(root.scripts["screenshots"]).toBe("node scripts/screenshots.mjs");
    const text = readFileSync(join(ROOT, "apps/api/wrangler.jsonc"), "utf8");
    const config = JSON.parse(text.replace(/^\s*\/\/.*$/gm, "")) as {
      vars?: Record<string, string>;
      env: { dev: { vars: Record<string, string>; workers_dev: boolean } };
    };
    expect(Object.keys(config.env.dev.vars)).toEqual(["MASTER_KEY"]);
    expect(config.env.dev.workers_dev).toBe(false);
    expect(config.vars).toBeUndefined();
  });
});
