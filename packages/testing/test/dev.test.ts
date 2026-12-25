import { spawn, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const packageDir = join(import.meta.dirname, "..");
const repoRoot = join(packageDir, "../..");

/** Starts `pnpm run dev` in @ce/testing on a free port and waits for its ready line. */
async function startDev(): Promise<{ url: string; stop: () => void }> {
  const child = spawn("pnpm", ["run", "dev"], {
    cwd: packageDir,
    env: { ...process.env, FAKE_BUILDBASE_PORT: "0" },
    detached: true,
    stdio: ["ignore", "pipe", "pipe"],
  });
  const stop = () => {
    if (child.pid !== undefined && child.exitCode === null) process.kill(-child.pid, "SIGTERM");
  };
  let output = "";
  const url = await new Promise<string>((resolve, reject) => {
    child.stdout.on("data", (chunk: Buffer) => {
      output += chunk.toString();
      const found = /ready at (http:\/\/[\d.:]+)/.exec(output)?.[1];
      if (found !== undefined) resolve(found);
    });
    child.stderr.on("data", (chunk: Buffer) => {
      output += chunk.toString();
    });
    child.once("exit", (code) => {
      reject(new Error(`pnpm dev exited with ${String(code)}: ${output}`));
    });
  });
  return { url, stop };
}

describe("pnpm dev", () => {
  it("AC-F001-1 pnpm dev starts the fake on a local port with no outside accounts", async () => {
    const { url: buildbase, stop } = await startDev();
    try {
      expect(await (await fetch(`${buildbase}/health`)).json()).toEqual({
        ok: true,
        fake: "buildbase",
      });

      // A seeded demo person signs in through the fake hosted page, over HTTP.
      const request = await fetch(`${buildbase}/api/v1/auth/request`, {
        method: "POST",
        body: JSON.stringify({
          orgId: "0123456789abcdef01234567",
          clientId: "fake-client-id",
          redirect: { success: "http://127.0.0.1/callback", error: "http://127.0.0.1/error" },
          state: "s",
        }),
      });
      const { data } = (await request.json()) as { data: { redirectUrl: string } };
      expect(data.redirectUrl.startsWith(buildbase)).toBe(true);
      const hosted = await fetch(data.redirectUrl, { redirect: "manual" });
      expect(new URL(hosted.headers.get("location") ?? "").searchParams.get("code")).toBeTruthy();
    } finally {
      stop();
    }
  }, 30_000);

  it("AC-F001-1 the root pnpm dev runs the fakes' dev task alongside the apps", () => {
    const manifest = JSON.parse(readFileSync(join(packageDir, "package.json"), "utf8")) as {
      scripts: Record<string, string>;
    };
    expect(manifest.scripts["dev"]).toBe("node src/dev/main.ts");
    const dry = spawnSync("pnpm", ["exec", "turbo", "run", "dev", "--dry=json"], {
      cwd: repoRoot,
      encoding: "utf8",
    });
    expect(dry.status, dry.stderr).toBe(0);
    const tasks = (JSON.parse(dry.stdout) as { tasks: { taskId: string }[] }).tasks.map(
      (task) => task.taskId,
    );
    expect(tasks).toEqual(expect.arrayContaining(["@ce/testing#dev", "@ce/api#dev"]));
  }, 30_000);
});
