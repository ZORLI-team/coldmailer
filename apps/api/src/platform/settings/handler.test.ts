// T-012: setting.changed clears the changed layer's cache entry (AC-F010-2),
// once per event, through the Worker's own handler registry.
import { newId } from "@ce/core/ids";
import { env } from "cloudflare:workers";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { migrate } from "../../events/fixtures/database.ts";
import { deliver } from "../../events/fixtures/messages.ts";
import { testRuntime } from "../../events/fixtures/runtime.ts";
import { handlers } from "../../events/handlers/index.ts";
import { createHandlerRegistry } from "../../events/registry.ts";
import { INSTANCE_ACCOUNT, kvSettingsCache } from "./cache.ts";
import { cachedText, change, settingsTest, type SettingsTest } from "./fixtures/settings.ts";
import { SETTINGS_CACHE_HANDLER, settingsCacheInvalidator } from "./handler.ts";

beforeAll(() => migrate(env.DB));

let test: SettingsTest;
afterEach(() => test.cleanUp());

describe("setting.changed", () => {
  it("AC-F010-2 clears the cached layer of the changed section, and skips a redelivery", async () => {
    test = settingsTest();
    const ws = test.workspace();
    const account = test.settings.forWorkspace(ws);
    await account.update(
      "test_outreach",
      { value: { dailySends: 3, firstEmailWords: 50, signOff: "Best", notes: "" }, version: 0 },
      change(),
    );
    const [event] = test.queues.sent.system;
    if (event === undefined) throw new Error("no setting.changed was sent");
    // A read that raced the change cached the layer again before the event arrived.
    await account.read("test_outreach");
    expect(await cachedText(ws, "test_outreach")).not.toBeNull();

    let clears = 0;
    const cache = kvSettingsCache(env.CACHE);
    const counted = {
      ...cache,
      clear: (...args: Parameters<typeof cache.clear>) => {
        clears += 1;
        return cache.clear(...args);
      },
    };
    const consumer = testRuntime(
      createHandlerRegistry().on(
        "setting.changed",
        settingsCacheInvalidator(() => Promise.resolve(counted)),
      ),
    );
    expect(await deliver(consumer.runtime, event)).toMatchObject({ acked: true });
    expect(await cachedText(ws, "test_outreach")).toBeNull();
    expect(await deliver(consumer.runtime, event)).toMatchObject({ acked: true });
    expect(clears).toBe(1);
  });

  it("AC-F010-2 the Worker's handler clears the instance layer through the CACHE binding", async () => {
    test = settingsTest();
    // The sequence engine also listens, for "Pause all sending" (CR-123, FLOW-3), and
    // tracking, for a lowered retention (CR-139).
    expect(handlers.handlersFor("setting.changed").map((each) => each.name)).toEqual([
      SETTINGS_CACHE_HANDLER,
      "tracking.retention_rescheduler",
      "sequences.sending_unblocked",
    ]);
    await test.settings.forInstance().read("test_platform");
    expect(await cachedText(INSTANCE_ACCOUNT, "test_platform")).not.toBeNull();
    const consumer = testRuntime(handlers);
    const event = {
      id: newId("evt"),
      type: "setting.changed",
      version: 1,
      occurredAt: consumer.clock.now(),
      workspaceId: null,
      subject: "setting:test_platform",
      actor: "usr_admin",
      correlationId: newId("cor"),
      causationId: null,
      payload: { scope: "instance", section: "test_platform", version: 1 },
    };
    expect(await deliver(consumer.runtime, event)).toMatchObject({ acked: true });
    expect(await cachedText(INSTANCE_ACCOUNT, "test_platform")).toBeNull();
  });
});
