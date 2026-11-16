// T-041: the stop-on-reply simulation's own parts (AC-F032-5): the rule it
// checks, its seeded random numbers and its timeline. Pure; no storage.
import { describe, expect, it } from "vitest";
import {
  stopOnReplyViolations,
  storedStepsAfterReplies,
  type SimParty,
  type SimReply,
} from "./invariants.ts";
import { timeline } from "./queue.ts";
import { seededRandom } from "./random.ts";

const parties: SimParty[] = [
  { id: "ana", company: "contoso.example" },
  { id: "ben", company: "contoso.example" },
  { id: "pat", company: null },
];

function reply(enrollment: string, storedOrder: number, triage: SimReply["triage"] = null) {
  return { enrollment, storedOrder, triage };
}

describe("the rule the simulation checks", () => {
  it("AC-F032-5 flags a step to a contact sent after their own reply, whatever triage said", () => {
    const replies = [reply("ana", 5, { order: 6, actions: ["stop_contact"] })];
    const sends = [
      { enrollment: "ana", position: 1, order: 2 },
      { enrollment: "ana", position: 2, order: 9 },
    ];
    expect(stopOnReplyViolations(parties, replies, sends)).toEqual([
      { enrollment: "ana", position: 2, sendOrder: 9, kind: "own_reply", replyOrder: 5 },
    ]);
  });

  it("AC-F032-5 flags a step to a colleague while the reply is untriaged or stopped the company", () => {
    const sends = [{ enrollment: "ben", position: 2, order: 9 }];
    expect(stopOnReplyViolations(parties, [reply("ana", 5)], sends)).toHaveLength(1);
    const company = reply("ana", 5, { order: 6, actions: ["stop_company"] });
    expect(stopOnReplyViolations(parties, [company], sends)[0]).toMatchObject({
      kind: "company_reply",
    });
    const late = reply("ana", 5, { order: 12, actions: ["stop_contact"] });
    expect(stopOnReplyViolations(parties, [late], sends)).toHaveLength(1);
  });

  it("AC-F032-5 allows a colleague's step once triage stopped only the replier, and earlier steps", () => {
    const released = reply("ana", 5, { order: 6, actions: ["stop_contact"] });
    const sends = [
      { enrollment: "ben", position: 1, order: 1 },
      { enrollment: "ben", position: 2, order: 9 },
      { enrollment: "pat", position: 2, order: 9 },
    ];
    expect(stopOnReplyViolations(parties, [released], sends)).toEqual([]);
  });

  it("AC-F032-5 allows steps after an out-of-office reply only once triage has paused its contact", () => {
    const away = {
      ...reply("ana", 5, { order: 7, actions: ["pause_contact"] }),
      outOfOffice: true,
    };
    const before = [
      { enrollment: "ana", position: 2, order: 6 },
      { enrollment: "ben", position: 2, order: 6 },
    ];
    expect(stopOnReplyViolations(parties, [away], before)).toHaveLength(2);
    const after = [
      { enrollment: "ana", position: 2, order: 9 },
      { enrollment: "ben", position: 2, order: 9 },
    ];
    expect(stopOnReplyViolations(parties, [away], after)).toEqual([]);
    expect(stopOnReplyViolations(parties, [reply("ana", 3), away], after)).toHaveLength(2);
  });

  it("AC-F032-5 reads the same rule from stored rows: no step stored after the contact's reply", () => {
    const steps = [
      { enrollment: "ana", position: 1, createdAt: 100 },
      { enrollment: "ana", position: 2, createdAt: 300 },
      { enrollment: "ben", position: 2, createdAt: 300 },
    ];
    const replies = [
      { enrollment: "ana", createdAt: 250 },
      { enrollment: "ana", createdAt: 200 },
    ];
    expect(storedStepsAfterReplies(steps, replies)).toEqual([
      { enrollment: "ana", position: 2, createdAt: 300 },
    ]);
  });
});

describe("the simulation's random numbers and timeline", () => {
  it("repeats the same numbers from the same seed, in range", () => {
    const first = seededRandom(41);
    const second = seededRandom(41);
    const a = Array.from({ length: 50 }, () => first.int(1, 6));
    const b = Array.from({ length: 50 }, () => second.int(1, 6));
    expect(a).toEqual(b);
    expect(a.every((n) => n >= 1 && n <= 6)).toBe(true);
    expect(new Set(a).size).toBeGreaterThan(3);
    expect(() => first.pick([])).toThrow();
  });

  it("gives events back in time order, and same-time events in either order across seeds", () => {
    const orders = new Set<string>();
    for (let seed = 1; seed <= 20; seed += 1) {
      const queue = timeline<string>(seededRandom(seed));
      queue.push(30, "late");
      queue.push(10, "reply");
      queue.push(10, "check");
      queue.push(20, "middle");
      const out: string[] = [];
      for (let next = queue.pop(); next !== null; next = queue.pop()) out.push(next.event);
      expect(out.slice(2)).toEqual(["middle", "late"]);
      expect(queue.size).toBe(0);
      orders.add(out.slice(0, 2).join(","));
    }
    expect(orders).toEqual(new Set(["reply,check", "check,reply"]));
  });
});
