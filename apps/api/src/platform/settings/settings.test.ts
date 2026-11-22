// T-012: settings on local D1 and KV: defaults, versioned changes with
// setting.changed and cache clearing (AC-F010-2), instance limits (AC-F010-3)
// and the audit log (AC-F010-4).
import { SETTINGS_CACHE_SECONDS } from "@ce/core/constants";
import { AppError } from "@ce/core/errors";
import { REDACTED } from "@ce/core/masking";
import { settings as settingsTable } from "@ce/db";
import { env } from "cloudflare:workers";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { migrate } from "../../events/fixtures/database.ts";
import { INSTANCE_ACCOUNT, settingsCacheKey } from "./cache.ts";
import { outreachSection, platformSection } from "./fixtures/sections.ts";
import { cachedText, change, settingsTest, type SettingsTest } from "./fixtures/settings.ts";

beforeAll(() => migrate(env.DB));

let test: SettingsTest;
afterEach(() => test.cleanUp());
const setUp = () => (test = settingsTest());

const errorOf = (promise: Promise<unknown>) =>
  promise.then(
    () => null,
    (thrown: unknown) => (thrown instanceof AppError ? thrown : null),
  );
const outreach = (changes: Record<string, unknown> = {}) => ({
  ...outreachSection.defaults,
  ...changes,
});

describe("reading", () => {
  it("AC-F010-1 a section nobody changed reads its default at version 0", async () => {
    setUp();
    const ws = test.workspace();
    expect(await test.settings.forWorkspace(ws).read("test_outreach")).toEqual({
      section: "test_outreach",
      scope: "workspace",
      layer: "workspace",
      value: outreachSection.defaults,
      source: "default",
      version: 0,
      updatedAt: null,
      updatedBy: null,
      limits: [
        { field: "dailySends", direction: "atMost", bound: outreachSection.defaults.dailySends },
        {
          field: "firstEmailWords",
          direction: "atMost",
          bound: outreachSection.defaults.firstEmailWords,
        },
      ],
    });
    expect(await test.settings.forWorkspace(ws).value(platformSection)).toEqual(
      platformSection.defaults,
    );
    expect((await errorOf(test.settings.forInstance().read("nope")))?.status).toBe(404);
  });
});

describe("changing", () => {
  it("AC-F010-2 a change bumps the version and emits setting.changed in the same batch", async () => {
    setUp();
    const ws = test.workspace();
    const who = change("usr_alice");
    const first = await test.settings
      .forWorkspace(ws)
      .update("test_outreach", { value: outreach({ dailySends: 12 }), version: 0 }, who);
    expect(first).toMatchObject({ version: 1, source: "workspace", updatedBy: "usr_alice" });
    expect(first.value["dailySends"]).toBe(12);
    const second = await test.settings
      .forWorkspace(ws)
      .update("test_outreach", { value: outreach({ dailySends: 14 }), version: 1 }, change());
    expect(second.version).toBe(2);

    const events = await test.outbox(ws);
    expect(events.map((row) => [row.type, row.payload])).toEqual([
      ["setting.changed", { scope: "workspace", section: "test_outreach", version: 1 }],
      ["setting.changed", { scope: "workspace", section: "test_outreach", version: 2 }],
    ]);
    expect(events[0]).toMatchObject({ actor: "usr_alice", correlationId: who.correlationId });
    expect(test.queues.sent.system.map((event) => event.payload["version"])).toEqual([1, 2]);

    const instance = await test.settings
      .forInstance()
      .update("test_platform", { value: { maintenance: true, banner: "" }, version: 0 }, change());
    expect(instance).toMatchObject({ layer: "instance", version: 1, source: "instance" });
    expect((await test.outbox(null)).map((row) => row.payload)).toEqual([
      { scope: "instance", section: "test_platform", version: 1 },
    ]);
  });

  it("AC-F010-2 refuses a change based on an old version, and two changes at once", async () => {
    setUp();
    const ws = test.workspace();
    const account = test.settings.forWorkspace(ws);
    await account.update(
      "test_outreach",
      { value: outreach({ dailySends: 9 }), version: 0 },
      change(),
    );
    const stale = await errorOf(
      account.update("test_outreach", { value: outreach({ dailySends: 8 }), version: 0 }, change()),
    );
    expect(stale).toMatchObject({ code: "resource.conflict", details: { version: 1 } });

    const racing = await Promise.allSettled(
      [10, 11].map((dailySends) =>
        account.update("test_outreach", { value: outreach({ dailySends }), version: 1 }, change()),
      ),
    );
    expect(racing.map((result) => result.status).sort()).toEqual(["fulfilled", "rejected"]);
    const read = await account.read("test_outreach");
    expect(read.version).toBe(2);
    expect(await test.outbox(ws)).toHaveLength(2);
    expect(await test.audit(ws)).toHaveLength(2);
  });

  it("AC-F010-2 saving the same value again changes nothing", async () => {
    setUp();
    const ws = test.workspace();
    const account = test.settings.forWorkspace(ws);
    const value = outreach({ signOff: "Thanks" });
    await account.update("test_outreach", { value, version: 0 }, change());
    expect((await account.update("test_outreach", { value, version: 1 }, change())).version).toBe(
      1,
    );
    expect(await test.outbox(ws)).toHaveLength(1);
  });

  it("AC-F010-1 refuses a value that does not match the section's schema", async () => {
    setUp();
    const ws = test.workspace();
    const bad = await errorOf(
      test.settings
        .forWorkspace(ws)
        .update("test_outreach", { value: { dailySends: "lots" }, version: 0 }, change()),
    );
    expect(bad).toMatchObject({ code: "validation.invalid_input", status: 400 });
    expect(JSON.stringify(bad?.details)).not.toContain("lots");
    expect(await test.outbox(ws)).toEqual([]);
  });
});

describe("the cache", () => {
  it("AC-F010-2 reads come from KV, and a change replaces the changed layer's entry at once", async () => {
    setUp();
    const ws = test.workspace();
    const account = test.settings.forWorkspace(ws);
    await account.read("test_outreach");
    expect(await cachedText(ws, "test_outreach")).toContain('"layer":null');
    expect(await cachedText(INSTANCE_ACCOUNT, "test_outreach")).toContain('"layer":null');

    await account.update(
      "test_outreach",
      { value: outreach({ dailySends: 7 }), version: 0 },
      change(),
    );
    // The old (empty) layer is gone; the read the change answers with cached the new one.
    const cached = await cachedText(ws, "test_outreach");
    expect(cached).toContain('"version":1');
    expect(cached).toContain('"dailySends":7');
    expect(await cachedText(INSTANCE_ACCOUNT, "test_outreach")).toContain('"layer":null');
    expect((await account.read("test_outreach")).value["dailySends"]).toBe(7);
  });

  it("AC-F010-2 a cached layer is trusted for SETTINGS_CACHE_SECONDS at most", async () => {
    setUp();
    const ws = test.workspace();
    const account = test.settings.forWorkspace(ws);
    await account.read("test_outreach");
    // A row written behind the cache's back (as by a missed clear) shows once the entry ages out.
    await test.runtime.db.batch([
      test.runtime.db.forWorkspace(ws).insert(settingsTable, {
        section: "test_outreach",
        version: 1,
        value: outreach({ dailySends: 5 }),
        updatedBy: "usr_elsewhere",
      }),
    ]);
    test.clock.advance(SETTINGS_CACHE_SECONDS * 1000 - 1);
    expect((await account.read("test_outreach")).source).toBe("default");
    test.clock.advance(1);
    expect(await account.read("test_outreach")).toMatchObject({ source: "workspace", version: 1 });
    expect(settingsCacheKey(ws, "test_outreach")).toBe(`settings:${ws}:test_outreach`);
  });
});

describe("instance limits", () => {
  it("AC-F010-3 a workspace override cannot exceed the instance's limit", async () => {
    setUp();
    const ws = test.workspace();
    const over = await errorOf(
      test.settings
        .forWorkspace(ws)
        .update(
          "test_outreach",
          { value: outreach({ dailySends: outreachSection.defaults.dailySends + 1 }), version: 0 },
          change(),
        ),
    );
    expect(over).toMatchObject({
      code: "setting.over_limit",
      status: 422,
      details: { fields: ["dailySends"] },
    });
    expect(await test.outbox(ws)).toEqual([]);
    expect(await test.audit(ws)).toEqual([]);
  });

  it("AC-F010-3 the instance sets the limits: raising one allows more, lowering one caps overrides", async () => {
    setUp();
    const ws = test.workspace();
    const raised = outreach({ dailySends: 60 });
    await test.settings
      .forInstance()
      .update("test_outreach", { value: raised, version: 0 }, change());
    const account = test.settings.forWorkspace(ws);
    expect(await account.read("test_outreach")).toMatchObject({
      source: "instance",
      value: raised,
    });
    await account.update(
      "test_outreach",
      { value: outreach({ dailySends: 50 }), version: 0 },
      change(),
    );

    await test.settings
      .forInstance()
      .update("test_outreach", { value: outreach({ dailySends: 40 }), version: 1 }, change());
    const capped = await account.read("test_outreach");
    expect(capped).toMatchObject({ source: "workspace", version: 1 });
    expect(capped.value["dailySends"]).toBe(40);
    expect(capped.limits[0]).toEqual({ field: "dailySends", direction: "atMost", bound: 40 });
  });

  it("AC-F010-3 a workspace cannot change an instance-wide section", async () => {
    setUp();
    const ws = test.workspace();
    const refused = await errorOf(
      test.settings
        .forWorkspace(ws)
        .update(
          "test_platform",
          { value: { maintenance: true, banner: "" }, version: 0 },
          change(),
        ),
    );
    expect(refused).toMatchObject({ code: "setting.instance_only", status: 409 });
    await test.settings
      .forInstance()
      .update(
        "test_platform",
        { value: { maintenance: true, banner: "Back soon" }, version: 0 },
        change(),
      );
    expect(await test.settings.forWorkspace(ws).read("test_platform")).toMatchObject({
      layer: "instance",
      source: "instance",
      value: { maintenance: true, banner: "Back soon" },
    });
  });
});

describe("the audit log", () => {
  it("AC-F010-4 every change is audited with actor, before and after, private fields left out", async () => {
    setUp();
    const ws = test.workspace();
    const account = test.settings.forWorkspace(ws);
    const who = change("usr_alice");
    await account.update(
      "test_outreach",
      { value: outreach({ signOff: "Cheers", notes: "private remark" }), version: 0 },
      who,
    );
    await account.update(
      "test_outreach",
      { value: outreach({ signOff: "Thanks", notes: "another remark" }), version: 1 },
      change("usr_bob"),
    );
    const rows = await test.audit(ws);
    expect(rows.map((row) => [row.actor, row.action, row.subject])).toEqual([
      ["usr_alice", "setting.changed", "setting:test_outreach"],
      ["usr_bob", "setting.changed", "setting:test_outreach"],
    ]);
    expect(rows[0]).toMatchObject({
      correlationId: who.correlationId,
      before: null,
      after: { version: 1, value: { signOff: "Cheers", notes: REDACTED } },
    });
    expect(rows[1]).toMatchObject({
      before: { version: 1, value: { signOff: "Cheers", notes: REDACTED } },
      after: { version: 2, value: { signOff: "Thanks", notes: REDACTED } },
    });
    const everything = JSON.stringify([rows, await test.outbox(ws), test.queues.all()]);
    expect(everything).not.toContain("remark");
  });
});
