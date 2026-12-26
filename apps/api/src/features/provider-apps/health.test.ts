// T-021: a provider app's health shows its status (Active, Testing warning,
// Broken), the mailboxes using it and refresh failures in 24 hours (AC-F017-4).
import { PROVIDER_APP_FAILURE_WINDOW_HOURS } from "@ce/core/constants";
import { newId, type Id } from "@ce/core/ids";
import { MS_PER_HOUR } from "@ce/core/time";
import { describe, expect, it } from "vitest";
import { healthStatus } from "./health.ts";
import { errorOf } from "../../http/fixtures/http.ts";
import {
  added,
  admin,
  clock,
  db,
  googleApp,
  listed,
  storedMicrosoftApp,
  newWorkspace,
  reportBroken,
  send,
  useProviderAppsApi,
} from "./fixtures/provider-apps-api.ts";
import { recordRefreshFailure } from "./failures.ts";
import { providerAppMailboxes } from "./usage.ts";

useProviderAppsApi();

const PATH = "/v1/provider-apps";

const base = {
  provider: "google" as const,
  audience: "internal" as const,
  publishingStatus: null,
  disabledAt: null,
  brokenAt: null,
};

describe("healthStatus", () => {
  it("AC-F017-4 orders the statuses: unsupported, disabled, broken, testing, active", () => {
    const now = Date.UTC(2026, 10, 15);
    const testing = {
      ...base,
      audience: "external" as const,
      publishingStatus: "testing" as const,
    };
    expect(healthStatus(base)).toBe("active");
    expect(healthStatus({ ...testing, publishingStatus: "production" })).toBe("active");
    expect(healthStatus(testing)).toBe("testing");
    expect(healthStatus({ ...testing, brokenAt: now })).toBe("broken");
    expect(healthStatus({ ...testing, brokenAt: now, disabledAt: now })).toBe("disabled");
    const microsoft = { ...base, provider: "microsoft" as const, disabledAt: now };
    expect(healthStatus(microsoft)).toBe("unsupported");
  });
});

describe("a provider app's health in the console", () => {
  it("AC-F017-4 shows Active, the Testing warning and Broken", async () => {
    const ws = newWorkspace();
    const as = admin(ws);
    const active = await added(
      await send("POST", PATH, as, googleApp({ name: "Brightside Google" })),
    );
    const testing = await added(
      await send(
        "POST",
        PATH,
        as,
        googleApp({ name: "Client X Google", audience: "external", publishingStatus: "testing" }),
      ),
    );
    const broken = await added(
      await send("POST", PATH, as, googleApp({ name: "Client Y Google" })),
    );
    expect(await reportBroken(ws, broken.id)).toBe(true);
    const byId = new Map((await listed(PATH, as)).map((item) => [item.id, item.health]));
    expect(byId.get(active.id)).toMatchObject({ status: "active", usable: true });
    expect(byId.get(testing.id)).toMatchObject({ status: "testing", usable: true });
    expect(byId.get(broken.id)).toMatchObject({ status: "broken", usable: false });
  });

  it("AC-F017-4 counts the mailboxes using it, in the workspace or across every workspace", async () => {
    const ws = newWorkspace();
    const app = await added(await send("POST", `${PATH}/instance`, admin(), googleApp()));
    const remove = providerAppMailboxes.define({
      name: "test-mailboxes",
      count: (_db, providerAppId, workspaceId) =>
        Promise.resolve(providerAppId !== app.id ? 0 : workspaceId === null ? 5 : 2),
    });
    try {
      const inWorkspace = (await listed(PATH, admin(ws))).find((item) => item.id === app.id);
      expect(inWorkspace?.health.mailboxes).toBe(2);
      const everywhere = (await listed(`${PATH}/instance`, admin())).find(
        (item) => item.id === app.id,
      );
      expect(everywhere?.health.mailboxes).toBe(5);
    } finally {
      remove();
    }
  });

  it("AC-F017-4 counts refresh failures in the last 24 hours only", async () => {
    const ws = newWorkspace();
    const as = admin(ws);
    const app = await added(await send("POST", PATH, as, googleApp()));
    const mailbox: Id<"mbx"> = newId("mbx");
    const now = clock.now();
    const windowStart = now - PROVIDER_APP_FAILURE_WINDOW_HOURS * MS_PER_HOUR;
    const row = { id: app.id, workspaceId: ws };
    const database = db();
    await database.batch([
      recordRefreshFailure(database, row, mailbox, windowStart - 1),
      recordRefreshFailure(database, row, mailbox, windowStart),
      recordRefreshFailure(database, row, mailbox, now - MS_PER_HOUR),
      recordRefreshFailure(database, row, newId("mbx"), now),
    ]);
    const health = async () => (await listed(PATH, as)).find((item) => item.id === app.id)?.health;
    expect((await health())?.refreshFailures).toBe(3);
    clock.advance(MS_PER_HOUR * 2);
    try {
      expect((await health())?.refreshFailures).toBe(2);
    } finally {
      clock.set(now);
    }
  });

  it("CR-146 an app stored for Microsoft is listed as unsupported, and cannot be used or changed", async () => {
    const ws = newWorkspace();
    const as = admin(ws);
    const id = await storedMicrosoftApp(ws, "Brightside Microsoft");
    const stored = (await listed(PATH, as)).find((item) => item.id === id);
    expect(stored?.health).toMatchObject({ status: "unsupported", usable: false });
    const changed = await send("PATCH", `${PATH}/${id}`, as, { name: "Renamed" });
    expect((await errorOf(changed)).code).toBe("provider_app.invalid_fields");
  });
});
