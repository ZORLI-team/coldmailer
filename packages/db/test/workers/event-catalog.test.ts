// T-007 integration (AC-F005-5): the unit of work wired to the @ce/core event
// catalog on local D1 refuses an unregistered event or a bad payload before
// commit, so neither the state change nor the outbox row is written.
import { createEvent, EVENT_CATALOG, validateEvent } from "@ce/core/events";
import { newId } from "@ce/core/ids";
import { applyD1Migrations } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import { createDatabase, eq, outboxEvents, settings } from "../../src/index.ts";

const WS = newId("ws");
const data = createDatabase(env.DB, { validateEvent });
const scoped = data.forWorkspace(WS);

beforeAll(async () => {
  await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
});

function sectionChanged(section: string) {
  return createEvent(EVENT_CATALOG.settingChanged, {
    workspaceId: WS,
    correlationId: newId("cor"),
    subject: section,
    payload: { scope: "workspace", section, version: 1 },
  });
}

async function rowsFor(section: string, eventId: string) {
  return {
    settings: await scoped.select(settings, { where: eq(settings.section, section) }),
    outbox: await scoped.select(outboxEvents, { where: eq(outboxEvents.id, eventId) }),
  };
}

describe("the event catalog in the unit of work on local D1", () => {
  it("AC-F005-5 commits a registered event with a valid payload and its state change", async () => {
    const event = sectionChanged("inbox");
    await scoped
      .unitOfWork()
      .add(scoped.insert(settings, { section: "inbox", value: { on: true } }))
      .emit(event)
      .commit();
    const rows = await rowsFor("inbox", event.id);
    expect(rows.settings).toHaveLength(1);
    expect(rows.outbox).toEqual([
      expect.objectContaining({
        type: "setting.changed",
        version: 1,
        subject: "inbox",
        correlationId: event.correlationId,
        payload: { scope: "workspace", section: "inbox", version: 1 },
      }),
    ]);
  });

  it("AC-F005-5 throws on emit for an unregistered type, before anything is committed", async () => {
    const event = { ...sectionChanged("tracking"), type: "setting.renamed" };
    const uow = scoped
      .unitOfWork()
      .add(scoped.insert(settings, { section: "tracking", value: { on: true } }));
    expect(() => uow.emit(event)).toThrow(
      expect.objectContaining({ code: "event.unregistered_type" }),
    );
    expect(await rowsFor("tracking", event.id)).toEqual({ settings: [], outbox: [] });
  });

  it("AC-F005-5 throws on emit for a payload that fails its schema, before anything is committed", async () => {
    const valid = sectionChanged("sending");
    const event = { ...valid, payload: { ...valid.payload, body: "Hello Jane" } };
    const uow = scoped
      .unitOfWork()
      .add(scoped.insert(settings, { section: "sending", value: { on: true } }));
    expect(() => uow.emit(event)).toThrow(
      expect.objectContaining({ code: "event.invalid_payload" }),
    );
    expect(await rowsFor("sending", event.id)).toEqual({ settings: [], outbox: [] });
  });
});
