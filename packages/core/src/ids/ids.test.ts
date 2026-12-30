import { describe, expect, expectTypeOf, it } from "vitest";
import { AppError } from "../errors/index.ts";
import {
  createIdFactory,
  ID_PREFIXES,
  idSchema,
  idTime,
  isId,
  isIdPrefix,
  newId,
  parseId,
  type Id,
  type IdPrefix,
} from "./index.ts";

const START = Date.UTC(2026, 10, 15);

/** A clock that moves only when the test moves it. */
function testClock(start: number) {
  let time = start;
  return { now: () => time, set: (next: number) => (time = next) };
}

function fixedRandom(fill: number) {
  return (bytes: Uint8Array) => {
    bytes.fill(fill);
  };
}

describe("newId", () => {
  it("AC-F003-3 uses exactly the prefixes listed in docs/ARCHITECTURE.md", () => {
    expect(ID_PREFIXES).toEqual([
      "ws",
      "usr",
      "mbx",
      "dom",
      "thr",
      "msg",
      "drf",
      "cmp",
      "seq",
      "enr",
      "co",
      "ct",
      "prs",
      "ofr",
      "evt",
      "cor",
      "app",
      "key",
      "tpl",
      "sig",
      "whk",
      "dlv",
      "cmt",
      "acn",
      "rel",
      "atr",
      "cms",
      "bkc",
      "mtg",
      "sgn",
      "tsk",
      "tty",
      "wrk",
      "trl",
      "egr",
      "plt",
      "gol",
      "win",
    ]);
  });

  it("AC-F003-3 returns a prefixed 26-character ULID for every registered prefix", () => {
    for (const prefix of ID_PREFIXES) {
      const id = newId(prefix);
      expect(id).toMatch(new RegExp(`^${prefix}_[0-7][0-9A-HJKMNP-TV-Z]{25}$`));
      expect(isId(id, prefix)).toBe(true);
    }
    expectTypeOf(newId("ws")).toEqualTypeOf<Id<"ws">>();
  });

  it("AC-F003-3 rejects unknown prefixes", () => {
    expect(() => newId("nope" as IdPrefix)).toThrow(AppError);
    expect(() => newId("ws_" as IdPrefix)).toThrow(
      expect.objectContaining({ code: "id.unknown_prefix", kind: "permanent" }),
    );
    expect(isIdPrefix("ws")).toBe(true);
    expect(isIdPrefix("WS")).toBe(false);
    expect(isIdPrefix(3)).toBe(false);
  });

  it("AC-F003-3 ids sort by creation time, also within one millisecond", () => {
    const clock = testClock(START);
    const make = createIdFactory({ now: clock.now });
    const ids: string[] = [];
    for (let index = 0; index < 50; index += 1) {
      if (index % 10 === 0) clock.set(clock.now() + 1);
      ids.push(make("msg"));
    }
    expect([...ids].sort()).toEqual(ids);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("AC-F003-3 stays in order when the clock runs backwards", () => {
    const clock = testClock(START);
    const make = createIdFactory({ now: clock.now, random: fixedRandom(0) });
    const first = make("evt");
    clock.set(START - 1000);
    const second = make("evt");
    expect(second > first).toBe(true);
    expect(idTime(second)).toBe(START);
  });

  it("encodes the creation time and is deterministic with a fixed clock and randomness", () => {
    const make = () => createIdFactory({ now: () => START, random: fixedRandom(31) });
    const id = make()("ws");
    expect(id).toBe(make()("ws"));
    expect(id.endsWith("Z".repeat(16))).toBe(true);
    expect(idTime(id)).toBe(START);
    expect(idTime(newId("cor"))).toBeGreaterThan(START);
  });

  it("fails rather than repeat an id when one millisecond runs out", () => {
    const make = createIdFactory({ now: () => START, random: fixedRandom(31) });
    make("ws");
    expect(() => make("ws")).toThrow(expect.objectContaining({ code: "id.clock_exhausted" }));
  });

  it("refuses a clock that gives an impossible time", () => {
    const make = createIdFactory({ now: () => -1 });
    expect(() => make("ws")).toThrow(AppError);
  });
});

describe("reading ids", () => {
  const id = newId("thr");

  it("AC-F003-3 isId and parseId accept only registered prefixes and ULIDs", () => {
    expect(isId(id)).toBe(true);
    expect(isId(id, "msg")).toBe(false);
    expect(isId("thr_123")).toBe(false);
    expect(isId(`zz_${id.slice(4)}`)).toBe(false);
    expect(isId(42)).toBe(false);
    expect(parseId(id, "thr")).toBe(id);
    expect(() => parseId(id, "msg")).toThrow(
      expect.objectContaining({ code: "id.invalid", status: 400 }),
    );
  });

  it("idSchema validates ids at boundaries", () => {
    const schema = idSchema("thr");
    expect(schema.parse(id)).toBe(id);
    expect(schema.safeParse(newId("msg")).success).toBe(false);
    expect(schema.safeParse(7).success).toBe(false);
  });
});
