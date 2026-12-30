// CR-255: a person or their agent records what came of outreach; an agent
// is asked on the right day whether the goal's other wins have come true,
// looks again when they have not, and later whether they still are.
import {
  WIN_CHECK_EVERY_DAYS,
  WIN_CHECKS_MAX,
  WIN_LOST_AFTER_CHECKS,
  WIN_RECHECK_DAYS,
} from "@ce/core/constants";
import { CHECK_WIN } from "@ce/core/tasks";
import { MS_PER_DAY } from "@ce/core/time";
import { eq, tasks, wins, type Row } from "@ce/db";
import { describe, expect, it } from "vitest";
import { addCompany, contextFor } from "../tasks/fixtures/rules.ts";
import {
  answerOf,
  clock,
  db,
  minute,
  PAGE,
  refusedWith,
  send,
  switchOff,
  team,
  useTasksApi,
  Worker,
  type As,
} from "../tasks/fixtures/tasks-api.ts";
import { checkEnded } from "./checks.ts";

useTasksApi();

type WinRow = Row<typeof wins>;
type WinView = Pick<WinRow, "id" | "win" | "status" | "link" | "nextCheckAt">;
const SEEN = { name: "holds", value: true, source_url: PAGE, quote: "a team of 12" };
const NOT_SEEN = { name: "holds", not_found: true };

async function setUp() {
  const { workspaceId, person } = await team();
  const companyId = await addCompany(workspaceId, "Copperleaf");
  return { workspaceId, person, companyId };
}
type SetUp = Awaited<ReturnType<typeof setUp>>;

const record = (person: As, body: object) => send("POST", "/v1/wins", person, body);
const listed = async (person: As, query = "") =>
  (await answerOf<{ items: WinView[] }>(send("GET", `/v1/wins${query}`, person))).items;
const live = async ({ person }: SetUp) => (await listed(person, "?win=live"))[0];

/** The day of the next look comes, and an agent does it. */
async function look(each: SetUp, answer: object): Promise<void> {
  const next = (await live(each))?.nextCheckAt;
  if (next == null) throw new Error("nobody looks again");
  clock.set(next);
  await minute();
  const worker = new Worker(each.person);
  const task = await worker.take();
  expect((await worker.result(task, [answer])).code).toBe("task.accepted");
  const repository = db().forWorkspace(each.workspaceId);
  const [row] = await repository.select(tasks, { where: eq(tasks.id, task.id) });
  if (row === undefined) throw new Error("no task");
  await checkEnded(contextFor(each.workspaceId), row);
  // The event can come twice.
  await checkEnded(contextFor(each.workspaceId), row);
}

const agreed = (companyId: string) => ({ companyId, goal: "mention", win: "agreed" });

describe("wins", () => {
  it("CR-255 recording one asks an agent to look for the next, on its day and not before", async () => {
    const each = await setUp();
    const { person, companyId } = each;
    await answerOf(record(person, { ...agreed(companyId), note: "Said so by phone" }));
    expect(await listed(person)).toMatchObject([
      { win: "live", status: "waiting", nextCheckAt: clock.now() + 7 * MS_PER_DAY },
      { win: "agreed", status: "won", note: "Said so by phone", nextCheckAt: null },
    ]);
    expect((await new Worker(person).ask()).code).not.toBe("task.taken");
    await look(each, SEEN);
    expect(await live(each)).toMatchObject({
      status: "won",
      link: PAGE,
      nextCheckAt: clock.now() + WIN_RECHECK_DAYS * MS_PER_DAY,
    });
  });

  it("CR-255 an agent looks again while it is not true, and stops after WIN_CHECKS_MAX", async () => {
    const each = await setUp();
    await answerOf(record(each.person, agreed(each.companyId)));
    for (let at = 1; at < WIN_CHECKS_MAX; at += 1) {
      await look(each, NOT_SEEN);
      expect(await live(each)).toMatchObject({
        status: "waiting",
        nextCheckAt: clock.now() + WIN_CHECK_EVERY_DAYS * MS_PER_DAY,
      });
    }
    await look(each, NOT_SEEN);
    expect(await live(each)).toMatchObject({ status: "waiting", nextCheckAt: null });
  });

  it("CR-255 a win is lost only when it is not seen WIN_LOST_AFTER_CHECKS times in a row", async () => {
    const each = await setUp();
    const { person, companyId } = each;
    await answerOf(record(person, { ...agreed(companyId), win: "live", link: PAGE }));
    for (let at = 1; at < WIN_LOST_AFTER_CHECKS; at += 1) {
      await look(each, NOT_SEEN);
      expect(await live(each)).toMatchObject({ status: "won" });
    }
    await look(each, NOT_SEEN);
    expect(await live(each)).toMatchObject({ status: "lost", nextCheckAt: null });
  });

  it("CR-255 taking one back ends the look for it, and recording it again brings it back", async () => {
    const each = await setUp();
    const { person, companyId, workspaceId } = each;
    await answerOf(record(person, { ...agreed(companyId), win: "live", happened: false }));
    const { id } = (await live(each)) ?? { id: "" };
    const undone = await answerOf<WinView>(send("POST", `/v1/wins/${id}/undo`, person));
    expect(undone).toMatchObject({ status: "undone", nextCheckAt: null });
    const [task] = await db().forWorkspace(workspaceId).select(tasks);
    expect(task).toMatchObject({ status: "cancelled" });
    const again = await answerOf<WinView>(record(person, { ...agreed(companyId), win: "live" }));
    expect(again).toMatchObject({ id, status: "won" });
    expect(again.nextCheckAt).not.toBeNull();
  });

  it("CR-255 a goal the workspace made works the same, and says what is wrong", async () => {
    const { person, companyId } = await setUp();
    const win = { key: "hired", name: "Joined the team", check: null, checkEveryDays: null };
    const goal = { name: "Hiring", sells: false, want: "them to join", lookFor: "their work" };
    await answerOf(send("PUT", "/v1/goals/hiring", person, { ...goal, wins: [win], keeps: [] }));
    const hired = { companyId, goal: "hiring", win: "hired" };
    expect(await answerOf(record(person, hired))).toMatchObject({
      goalName: "Hiring",
      winName: "Joined the team",
      status: "won",
    });
    const refused = async (over: object, status: number) =>
      (await refusedWith(record(person, { ...hired, ...over }), status)).code;
    expect(await refused({ win: "fired" }, 422)).toBe("win.unknown");
    expect(await refused({ happened: false }, 422)).toBe("win.not_checkable");
    expect(await refused({ goal: "nothing" }, 404)).toBe("goal.not_found");
  });

  it("CR-259 a win can happen again, each with its own link, and is told apart from a change", async () => {
    const { person, companyId } = await setUp();
    const live = { ...agreed(companyId), win: "live" };
    const second = { ...live, again: true, link: `${PAGE}/second` };
    const tell = async (body: object) => (await answerOf<WinRow>(record(person, body))).occurrence;
    expect(await tell({ ...live, link: PAGE })).toBe(1);
    expect(await tell(second)).toBe(2);
    // The same call tried again, and a note on the first.
    expect(await tell(second)).toBe(2);
    expect(await tell({ ...live, link: PAGE, note: "In the footer" })).toBe(1);
    const [latest] = await listed(person, "?win=live");
    await answerOf(send("POST", `/v1/wins/${latest?.id ?? ""}/undo`, person));
    // The one taken back is not changed in place of the one that stands.
    expect(await tell({ ...live, note: "In the text" })).toBe(1);
    expect(await tell({ ...live, again: true, link: `${PAGE}/third` })).toBe(2);
    expect((await listed(person, "?win=live&status=won")).map(({ link }) => link)).toEqual([
      `${PAGE}/third`,
      PAGE,
    ]);
    const waiting = { ...live, again: true, happened: false };
    expect((await refusedWith(record(person, waiting), 400)).code).toBe("validation.invalid_input");
  });

  it("CR-255 nobody is asked to look while the task type is off", async () => {
    const { person, companyId, workspaceId } = await setUp();
    await switchOff(person, CHECK_WIN);
    await answerOf(record(person, agreed(companyId)));
    expect(await db().forWorkspace(workspaceId).select(tasks)).toEqual([]);
  });
});
