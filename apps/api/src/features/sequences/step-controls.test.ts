// CR-139: a step's tracking controls belong to one version of its sequence.
// Saving a new version carries them to the step with the same words, or to
// the step in the same place when the number of steps is kept, and never to
// a step that only moved into another step's place. Fake values only.
import { newId } from "@ce/core/ids";
import { sequenceSteps, trackingControls } from "@ce/db";
import { describe, expect, it } from "vitest";
import { db, provisionedWorkspace, useMailboxesApi } from "../mailboxes/fixtures/mailboxes-api.ts";
import { carriedControls, carriedPositions } from "./step-controls.ts";
import type { StepRow } from "./store.ts";

useMailboxesApi();

const step = (position: number, body: string): StepRow => ({
  workspaceId: "ws_test",
  createdAt: 0,
  updatedAt: 0,
  sequenceId: "seq_test",
  version: 1,
  position,
  delayDays: position === 1 ? 0 : 3,
  subject: position === 1 ? "Payments" : null,
  body,
});
const input = (body: string, subject: string | null = null) => ({ delayDays: 3, subject, body });

describe("step controls across versions", () => {
  it("CR-139 a new first step moves the others' controls with their words", () => {
    const before = [step(1, "Hi"), step(2, "Following up"), step(3, "Last note")];
    const after = [
      input("New opener", "Payments"),
      input("Hi"),
      input("Following up"),
      input("Last note"),
    ];
    expect([...carriedPositions(before, after)]).toEqual([
      [2, 1],
      [3, 2],
      [4, 3],
    ]);
  });

  it("CR-139 with the same number of steps, an edited step keeps its place's controls and swapped steps keep their own", () => {
    const before = [step(1, "Hi"), step(2, "Following up")];
    const after = [input("Hi", "Payments"), input("Following up, with a case study")];
    expect([...carriedPositions(before, after)]).toEqual([
      [1, 1],
      [2, 2],
    ]);
    const swapped = [input("Following up"), input("Hi", "Payments")];
    expect([...carriedPositions(before, swapped)]).toEqual([
      [1, 2],
      [2, 1],
    ]);
  });

  it("CR-139 saving a version copies the carried controls to it", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const database = db();
    const workspace = database.forWorkspace(workspaceId);
    const sequence = { id: newId("seq"), version: 1 };
    await database.batch([
      workspace.insert(trackingControls, {
        target: "step",
        targetId: sequence.id,
        version: 1,
        position: 2,
        opens: false,
        clicks: null,
        untrackedLinks: ["https://cal.example/*"],
        updatedBy: "usr_owner",
      }),
    ]);
    const before = [step(1, "Hi"), step(2, "Following up")];
    const writes = await carriedControls(
      database,
      workspaceId,
      sequence,
      { before, after: [input("New opener", "Payments"), input("Hi"), input("Following up")] },
      2,
    );
    const [first, ...others] = writes;
    if (first === undefined) throw new Error("nothing was carried");
    await database.batch([first, ...others]);
    const rows = await workspace.select(trackingControls);
    expect(
      rows.map(({ version, position, opens, untrackedLinks }) => ({
        version,
        position,
        opens,
        untrackedLinks,
      })),
    ).toEqual([
      { version: 1, position: 2, opens: false, untrackedLinks: ["https://cal.example/*"] },
      { version: 2, position: 3, opens: false, untrackedLinks: ["https://cal.example/*"] },
    ]);
    expect(await workspace.select(sequenceSteps)).toEqual([]);
  });
});
