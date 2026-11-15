import BuildBase from "@buildbase/sdk";
import { describe, expect, it } from "vitest";
import { createFakeBuildBase } from "../src/buildbase/index.ts";
import { seedDemo, seedWorkspace } from "../src/seed/index.ts";
import { serveFakes } from "../src/serve/index.ts";
import { workersTestConfig } from "../src/vitest/index.ts";

describe("seed helpers", () => {
  it("creates workspaces with an admin owner and reuses people across workspaces", () => {
    const fake = createFakeBuildBase();
    const first = seedWorkspace(fake, {
      name: "One",
      owner: { email: "a@example.com" },
      members: [{ email: "b@example.com", role: "editor" }],
    });
    const second = seedWorkspace(fake, {
      name: "Two",
      owner: { email: "b@example.com" },
    });

    expect(first.workspace.createdBy).toBe(first.owner._id);
    expect(second.owner._id).toBe(first.members.get("b@example.com")?._id);
    expect(fake.state.users.size).toBe(2);
    expect(fake.state.members.map((m) => [m.workspace, m.user.email, m.role])).toEqual([
      [first.workspace._id, "a@example.com", "admin"],
      [first.workspace._id, "b@example.com", "editor"],
      [second.workspace._id, "b@example.com", "admin"],
    ]);
  });

  it("gives every run the same ids", () => {
    const ids = () => {
      const fake = createFakeBuildBase();
      return seedDemo(fake).map((seeded) => [seeded.workspace._id, seeded.owner._id]);
    };
    expect(ids()).toEqual(ids());
    expect(ids()[0]?.[0]).toMatch(/^[0-9a-f]{24}$/);
  });

  it("refuses a member for an unknown workspace", () => {
    const fake = createFakeBuildBase();
    const user = fake.addUser({ email: "a@example.com" });
    expect(() => fake.addMember("missing", user._id, "admin")).toThrow(/unknown workspace/);
  });
});

describe("serveFakes", () => {
  it("serves both fakes on local ports for the SDK over real HTTP", async () => {
    const fakes = await serveFakes({ buildbasePort: 0, modelsPort: 0, seed: seedDemo });
    try {
      expect(fakes.buildbase.baseUrl).toBe(fakes.urls.buildbase);
      const owner = [...fakes.buildbase.state.users.values()][0];
      const sessionId = fakes.buildbase.signIn(owner?._id ?? "");
      const sdk = BuildBase({
        serverUrl: fakes.urls.buildbase,
        orgId: fakes.buildbase.config.orgId,
      });
      const workspaces = await sdk.withSession(sessionId).workspace.list();
      expect(workspaces.map((w) => w.name)).toEqual(["Founder workspace", "Team workspace"]);

      const health = await fetch(`${fakes.urls.models}/health`);
      expect(health.status).toBe(200);
    } finally {
      await fakes.close();
    }
  });
});

describe("serveFakes in a browser", () => {
  it("AC-F001-1 T-077 the fake BuildBase answers browsers across origins, so the app signs in under pnpm dev", async () => {
    const fakes = await serveFakes({ buildbasePort: 0, modelsPort: 0, seed: seedDemo });
    try {
      const preflight = await fetch(`${fakes.urls.buildbase}/api/v1/auth/request`, {
        method: "OPTIONS",
        headers: {
          Origin: "http://localhost:5173",
          "Access-Control-Request-Method": "POST",
          "Access-Control-Request-Headers": "content-type",
        },
      });
      expect(preflight.status).toBe(204);
      expect(preflight.headers.get("Access-Control-Allow-Origin")).toBe("http://localhost:5173");
      expect(preflight.headers.get("Access-Control-Allow-Credentials")).toBe("true");
      const health = await fetch(`${fakes.urls.buildbase}/health`, {
        headers: { Origin: "http://localhost:5173" },
      });
      expect(health.headers.get("Access-Control-Allow-Origin")).toBe("http://localhost:5173");
      expect(await health.json()).toEqual({ ok: true, fake: "buildbase" });
    } finally {
      await fakes.close();
    }
    const plain = await serveFakes({ buildbasePort: 0, modelsPort: 0, cors: false });
    try {
      const health = await fetch(`${plain.urls.buildbase}/health`, {
        headers: { Origin: "http://localhost:5173" },
      });
      expect(health.headers.get("Access-Control-Allow-Origin")).toBeNull();
    } finally {
      await plain.close();
    }
  });
});

describe("workersTestConfig", () => {
  it("runs Workers tests in workerd with the Worker's Wrangler config", () => {
    const config = workersTestConfig({ include: ["test/**/*.test.ts"] });
    expect(config.test?.include).toEqual(["test/**/*.test.ts"]);
    expect(config.plugins).toHaveLength(1);
    expect(workersTestConfig().test?.include).toEqual(["src/**/*.test.ts", "test/**/*.test.ts"]);
  });
});
