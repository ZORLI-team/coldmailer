// T-021: a provider app's health shows its status (Active, Testing warning,
// Broken), the mailboxes using it, refresh failures in 24 hours and the
// Microsoft secret's expiry (AC-F017-4).
import {
  PROVIDER_APP_FAILURE_WINDOW_HOURS,
  PROVIDER_APP_SECRET_WARN_DAYS,
} from "@ce/core/constants";
import { newId, type Id } from "@ce/core/ids";
import { describe, expect, it } from "vitest";
import { healthStatus, secretExpiresInDays } from "./health.ts";
import {
  added,
  admin,
  clock,
  db,
  googleApp,
  listed,
  microsoftApp,
  newWorkspace,
  reportBroken,
  send,
  useProviderAppsApi,
} from "./fixtures/provider-apps-api.ts";
import { recordRefreshFailure } from "./failures.ts";
import { providerAppMailboxes } from "./usage.ts";
import { timeToDay } from "./model.ts";

useProviderAppsApi();

const PATH = "/v1/provider-apps";
const MS_PER_HOUR = 60 * 60 * 1000;
const MS_PER_DAY = 24 * MS_PER_HOUR;

const base = {
  provider: "google" as const,
  audience: "internal" as const,
  publishingStatus: null,
  secretExpiresAt: null,
  disabledAt: null,
  brokenAt: null,
};

describe("healthStatus", () => {
  it("AC-F017-4 orders the statuses: disabled, broken, expired, testing, expiring, active", () => {
    const now = Date.UTC(2026, 10, 15);
    const testing = {
      ...base,
      audience: "external" as const,
      publishingStatus: "testing" as const,
    };
    const microsoft = {
      ...base,
      provider: "microsoft" as const,
      audience: "multi_tenant" as const,
    };
    const soon = now + PROVIDER_APP_SECRET_WARN_DAYS * MS_PER_DAY;
    const later = soon + MS_PER_DAY;
    expect(healthStatus(base, now)).toBe("active");
    expect(healthStatus({ ...testing, publishingStatus: "production" }, now)).toBe("active");
    expect(healthStatus(testing, now)).toBe("testing");
    expect(healthStatus({ ...testing, brokenAt: now }, now)).toBe("broken");
    expect(healthStatus({ ...testing, brokenAt: now, disabledAt: now }, now)).toBe("disabled");
    expect(healthStatus({ ...microsoft, secretExpiresAt: later }, now)).toBe("active");
    expect(healthStatus({ ...microsoft, secretExpiresAt: soon }, now)).toBe("secret_expiring");
    expect(healthStatus({ ...microsoft, secretExpiresAt: now }, now)).toBe("secret_expired");
    expect(secretExpiresInDays({ ...microsoft, secretExpiresAt: soon }, now)).toBe(
      PROVIDER_APP_SECRET_WARN_DAYS,
    );
    expect(secretExpiresInDays({ ...microsoft, secretExpiresAt: now - MS_PER_DAY }, now)).toBe(-1);
    expect(secretExpiresInDays(base, now)).toBeNull();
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
      await send("POST", PATH, as, microsoftApp({ name: "Footnote Microsoft" })),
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

  it("AC-F017-4 shows the days until a Microsoft secret expires, and warns before it does", async () => {
    const ws = newWorkspace();
    const as = admin(ws);
    const now = clock.now();
    const expiring = timeToDay(now + (PROVIDER_APP_SECRET_WARN_DAYS - 7) * MS_PER_DAY);
    const app = await added(
      await send("POST", PATH, as, microsoftApp({ secretExpiresOn: expiring })),
    );
    expect(app.health).toMatchObject({
      status: "secret_expiring",
      usable: true,
      secretExpiresInDays: PROVIDER_APP_SECRET_WARN_DAYS - 7,
    });
    const expired = await send("PATCH", `${PATH}/${app.id}`, as, {
      secretExpiresOn: timeToDay(now - MS_PER_DAY),
    });
    expect(await expired.json()).toMatchObject({
      providerApp: { health: { status: "secret_expired", usable: false } },
    });
  });
});
