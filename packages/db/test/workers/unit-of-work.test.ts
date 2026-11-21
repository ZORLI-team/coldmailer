// AC-F004-3 on local D1: a state change and its outbox rows commit together or not at all.
import { newId } from "@ce/core/ids";
import { applyD1Migrations } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import { createDatabase, eq, outboxEvents, settings, type OutboxEvent } from "../../src/index.ts";

const WS = newId("ws");
const data = createDatabase(env.DB);
const scoped = data.forWorkspace(WS);

function changed(section: string, id = newId("evt")): OutboxEvent {
  return {
    id,
    type: "setting.changed",
    version: 1,
    occurredAt: Date.now(),
    workspaceId: WS,
    correlationId: newId("cor"),
    payload: { section },
  };
}

beforeAll(async () => {
  await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
});

describe("unit of work on local D1", () => {
  it("AC-F004-3 commits a state change and its outbox row together", async () => {
    const id = newId("evt");
    const event = changed("inbox", id);
    await scoped
      .unitOfWork()
      .add(scoped.insert(settings, { section: "inbox", value: { on: true } }))
      .emit(event)
      .commit();
    expect(await scoped.select(settings, { where: eq(settings.section, "inbox") })).toHaveLength(1);
    const [row] = await scoped.select(outboxEvents, { where: eq(outboxEvents.id, id) });
    expect(row).toMatchObject({
      workspaceId: WS,
      type: "setting.changed",
      payload: { section: "inbox" },
      dispatchedAt: null,
    });
  });

  it("AC-F004-3 commits nothing when any statement in the batch fails", async () => {
    const taken = newId("evt");
    await scoped.unitOfWork().emit(changed("first", taken)).commit();

    const uow = scoped
      .unitOfWork()
      .add(scoped.insert(settings, { section: "tracking", value: { on: true } }))
      .add(scoped.update(settings, { version: 9 }, eq(settings.section, "inbox")))
      .emit(changed("tracking", taken));
    await expect(uow.commit()).rejects.toMatchObject({ code: "resource.conflict" });

    expect(await scoped.select(settings, { where: eq(settings.section, "tracking") })).toEqual([]);
    expect(
      (await scoped.select(settings, { where: eq(settings.section, "inbox") }))[0]?.version,
    ).toBe(1);
    const outbox = await scoped.select(outboxEvents, { where: eq(outboxEvents.id, taken) });
    expect(outbox.map((row) => row.payload)).toEqual([{ section: "first" }]);
  });
});
