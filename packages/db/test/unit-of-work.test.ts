import { AppError, CORE_ERRORS } from "@ce/core/errors";
import { newId } from "@ce/core/ids";
import { describe, expect, it, vi } from "vitest";
import { createDatabase, settings, type OutboxEvent } from "../src/index.ts";
import { stubD1 } from "./stub-d1.ts";

const NOW = Date.UTC(2026, 10, 15);
const WS = newId("ws");

function event(overrides: Partial<OutboxEvent> = {}): OutboxEvent {
  return {
    id: newId("evt"),
    type: "setting.changed",
    version: 1,
    occurredAt: "2026-11-15T10:00:00.000Z",
    workspaceId: WS,
    subject: "mail",
    actor: newId("usr"),
    correlationId: newId("cor"),
    causationId: null,
    payload: { section: "mail" },
    ...overrides,
  };
}

function setup(validateEvent?: (event: OutboxEvent) => void) {
  const stub = stubD1();
  const data = createDatabase(stub.d1, { now: () => NOW, validateEvent });
  return { ...stub, scoped: data.forWorkspace(WS) };
}

describe("unit of work", () => {
  it("AC-F004-3 puts a state change and its outbox row in the same batch", async () => {
    const { scoped, batches } = setup();
    const uow = scoped.unitOfWork();
    const emitted = event();
    uow.add(scoped.update(settings, { version: 2 })).emit(emitted);
    expect(uow.size).toBe(2);
    await uow.commit();
    expect(batches).toHaveLength(1);
    const [change, outbox] = batches[0] ?? [];
    expect(change?.sql).toMatch(/^update "settings"/);
    expect(outbox?.sql).toMatch(/^insert into "outbox_events"/);
    expect(outbox?.params).toEqual(
      expect.arrayContaining([
        emitted.id,
        WS,
        "setting.changed",
        Date.parse("2026-11-15T10:00:00.000Z"),
        JSON.stringify({ section: "mail" }),
      ]),
    );
  });

  it("AC-F004-3 refuses an event for another workspace before commit", () => {
    const { scoped } = setup();
    const uow = scoped.unitOfWork();
    expect(() => uow.emit(event({ workspaceId: newId("ws") }))).toThrow(
      expect.objectContaining({ code: "db.scope_mismatch" }),
    );
    expect(() => uow.emit(event({ workspaceId: null }))).toThrow(AppError);
    expect(uow.size).toBe(0);
  });

  it("AC-F004-3 refuses a malformed event before commit", () => {
    const { scoped } = setup();
    const uow = scoped.unitOfWork();
    for (const bad of [
      event({ id: newId("msg") }),
      event({ type: "SettingChanged" }),
      event({ occurredAt: "yesterday" }),
      event({ version: 0 }),
    ])
      expect(() => uow.emit(bad)).toThrow(
        expect.objectContaining({ code: "validation.invalid_input" }),
      );
    expect(uow.size).toBe(0);
  });

  it("AC-F004-3 runs the catalog check on every emitted event", () => {
    const validate = vi.fn((emitted: OutboxEvent) => {
      if (emitted.type === "unknown.happened") throw new AppError(CORE_ERRORS.invalidInput);
    });
    const { scoped } = setup(validate);
    const uow = scoped.unitOfWork();
    uow.emit(event({ occurredAt: NOW }));
    expect(() => uow.emit(event({ type: "unknown.happened" }))).toThrow(AppError);
    expect(validate).toHaveBeenCalledTimes(2);
    expect(uow.size).toBe(1);
  });

  it("commits once, and an empty unit of work writes nothing", async () => {
    const { scoped, batches } = setup();
    const empty = scoped.unitOfWork();
    expect(await empty.commit()).toEqual([]);
    expect(batches).toHaveLength(0);
    await expect(empty.commit()).rejects.toMatchObject({ code: "db.already_committed" });
    expect(() => empty.emit(event())).toThrow(
      expect.objectContaining({ code: "db.already_committed" }),
    );
  });

  it("instance units of work take only instance events", async () => {
    const stub = stubD1();
    const instance = createDatabase(stub.d1).forInstance();
    await instance
      .unitOfWork()
      .emit(event({ workspaceId: null }))
      .commit();
    expect(stub.batches[0]?.[0]?.params).not.toContain(WS);
  });
});
