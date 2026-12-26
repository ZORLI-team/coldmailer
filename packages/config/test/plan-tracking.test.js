// @ts-check
/** Checks that docs/plan/TASKS.md keeps the rules of F-002 (plan tracking). */
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { at, repoRoot } from "./helpers.js";

const STATUSES = ["todo", "in progress", "blocked", "in review", "done"];
const APPROVAL = /^Approved by \S.* on \d{4}-\d{2}-\d{2}\.?$/m;

/**
 * @typedef {{ id: string, title: string, phase: number, status: string, kind: string,
 *   depends: string[], checklists: string[], boxes: { ticked: boolean, text: string }[],
 *   evidence: string, body: string }} Task
 */

/**
 * Splits TASKS.md into tasks, numbering phases by their `## ` headings.
 * @param {string} text
 * @returns {Task[]}
 */
function parseTasks(text) {
  /** @type {Task[]} */
  const tasks = [];
  let phase = -1;
  for (const section of text.split(/^(?=## |### )/m)) {
    if (section.startsWith("## ")) {
      phase += 1;
      continue;
    }
    const head = /^### (T-\d{3}) (.+)$/m.exec(section);
    if (!head?.[1] || !head[2]) continue;
    const field = (/** @type {RegExp} */ re) => re.exec(section)?.[1]?.trim() ?? "";
    const list = (/** @type {string} */ value) => value.match(/[A-Z]+(?:-[A-Z]+)?-\d+/g) ?? [];
    const doneWhen = section.split(/^Done when:$/m)[1]?.split(/^Evidence:$/m)[0] ?? "";
    tasks.push({
      id: head[1],
      title: head[2].trim(),
      phase,
      status: field(/^\*\*Status:\*\* (.+)$/m),
      kind: field(/^Kind: ([a-z]+)\./m),
      depends: list(field(/Depends on: ([^.]*)\./m)),
      checklists: field(/^Checklists: (.*)$/m).match(/CL-[A-Z]+/g) ?? [],
      boxes: [...doneWhen.matchAll(/^- \[( |x)\] (.+)$/gm)].map((m) => ({
        ticked: m[1] === "x",
        text: m[2] ?? "",
      })),
      evidence: (section.split(/^Evidence:$/m)[1] ?? "").trim(),
      body: section,
    });
  }
  return tasks;
}

/**
 * Rows of the change-request table: id, task and status.
 * @param {string} text
 * @returns {{ id: string, task: string, status: string }[]}
 */
function parseChangeRequests(text) {
  return text
    .split("\n")
    .map((line) => line.split("|").map((cell) => cell.trim()))
    .filter((cells) => /^CR-\d+$/.test(cells[1] ?? ""))
    .map((cells) => ({ id: cells[1] ?? "", task: cells[2] ?? "", status: cells.at(-2) ?? "" }));
}

/**
 * Every way the plan breaks the tracking rules, as readable sentences.
 * @param {string} tasksText
 * @param {string} changeRequestsText
 * @returns {string[]}
 */
function planProblems(tasksText, changeRequestsText) {
  const tasks = parseTasks(tasksText);
  const requests = parseChangeRequests(changeRequestsText);
  const byId = new Map(tasks.map((task) => [task.id, task]));
  const gates = tasks.filter((task) => task.kind === "gate");
  /** @type {string[]} */
  const problems = [];
  for (const task of tasks) {
    const { id, status } = task;
    if (!STATUSES.includes(status)) problems.push(`${id} has unknown status "${status}"`);
    if (status === "in review" && task.kind !== "gate")
      problems.push(`${id} is in review but is not a gate`);
    if (["in progress", "in review", "done"].includes(status)) {
      for (const dep of task.depends) {
        if (byId.get(dep)?.status !== "done")
          problems.push(`${id} is ${status} before ${dep} is done`);
      }
      const gate = gates.find((g) => g.phase === task.phase - 1);
      if (gate && gate.status !== "done")
        problems.push(`${id} started before gate ${gate.id} was approved`);
    }
    if (status === "done") {
      for (const box of task.boxes)
        if (!box.ticked) problems.push(`${id} is done with "${box.text}" unticked`);
      if (task.evidence === "") problems.push(`${id} is done without evidence`);
      for (const checklist of task.checklists) {
        if (!task.evidence.includes(checklist))
          problems.push(`${id} is done without ${checklist} results`);
      }
    }
    if (status === "blocked") {
      const named = new Set(task.body.match(/CR-\d+/g) ?? []);
      const open = requests.filter(
        (cr) => cr.task === id && named.has(cr.id) && cr.status.startsWith("open"),
      );
      if (open.length === 0)
        problems.push(`${id} is blocked without naming an open change request for it`);
    }
    if (task.kind === "gate") {
      const approved = APPROVAL.test(task.body);
      if (status === "done" && !approved)
        problems.push(`${id} is done without a person's approval`);
      const box = task.boxes.find((b) => b.text === "human approved");
      if (box?.ticked && !approved)
        problems.push(`${id} ticks "human approved" without a person's approval`);
    }
  }
  return problems;
}

/**
 * Subjects and changed files of the task commits (`T-0xx: <title>`, not the status-only ones).
 * Empty when git history is not available.
 * @returns {{ subject: string, files: string[] }[]}
 */
function taskCommits() {
  const log = spawnSync("git", ["log", "--format=%x00%s", "--name-only"], {
    cwd: repoRoot,
    encoding: "utf8",
    // The history only grows, and it passed the default limit of 1 MiB.
    maxBuffer: Number.POSITIVE_INFINITY,
  });
  // A failed read must not pass as "no task commits" (CI checks out the whole history).
  if (log.status !== 0) throw new Error(`git log failed: ${log.stderr}`);
  return log.stdout
    .split("\0")
    .slice(1)
    .map((entry) => {
      const [subject = "", ...files] = entry.split("\n").filter((line) => line !== "");
      return { subject, files };
    })
    .filter(
      (commit) => /^T-\d{3}: /.test(commit.subject) && !/: in progress$/.test(commit.subject),
    );
}

const FIXTURE_REQUESTS = `| Id | Task | Kind | Summary | Proposal | Raised | Status |
| --- | --- | --- | --- | --- | --- | --- |
| CR-001 | T-002 | File scope | s | p | 2026-01-01 | open |
| CR-002 | T-003 | File scope | s | p | 2026-01-01 | closed: answered |
`;

/**
 * A two-phase plan; each argument is the text from the status line to the end of that task.
 * @param {{ a?: string, b?: string, gate?: string, c?: string }} parts
 */
function fixture(parts) {
  const a =
    parts.a ??
    "**Status:** done\n\nKind: setup. Depends on: none.\n\nChecklists: CL-CODE.\n\nDone when:\n\n- [x] implemented\n\nEvidence:\n\n- CL-CODE: pass.\n";
  const b =
    parts.b ??
    "**Status:** todo\n\nKind: docs. Depends on: T-001.\n\nChecklists: CL-DOCS.\n\nDone when:\n\n- [ ] documented\n\nEvidence:\n";
  const gate =
    parts.gate ??
    "**Status:** todo\n\nKind: gate. Depends on: T-002.\n\nChecklists: CL-GATE.\n\nDone when:\n\n- [ ] checklist passed\n- [ ] human approved\n\nEvidence:\n";
  const c =
    parts.c ??
    "**Status:** todo\n\nKind: backend. Depends on: T-009.\n\nChecklists: CL-CODE.\n\nDone when:\n\n- [ ] implemented\n\nEvidence:\n";
  return `# Tasks\n\n## P0 Foundation, gate T-009\n\n### T-001 First\n\n${a}\n### T-002 Second\n\n${b}\n### T-009 Gate G0\n\n${gate}\n## P1 Next, gate T-019\n\n### T-010 Third\n\n${c}`;
}

/** @param {Parameters<typeof fixture>[0]} parts */
const problemsIn = (parts) => planProblems(fixture(parts), FIXTURE_REQUESTS);

describe("plan tracking (F-002)", () => {
  const tasksText = readFileSync(at("docs/plan/TASKS.md"), "utf8");
  const requestsText = readFileSync(at("docs/plan/CHANGE-REQUESTS.md"), "utf8");

  it("AC-F002-1 every task in docs/plan/TASKS.md shows one of the five statuses", () => {
    const tasks = parseTasks(tasksText);
    expect(tasks.length).toBeGreaterThan(70);
    for (const task of tasks) expect(STATUSES, `${task.id} status`).toContain(task.status);
  });

  it("AC-F002-1 rejects an unknown status, and in review on a task that is not a gate", () => {
    expect(problemsIn({})).toEqual([]);
    expect(problemsIn({ b: "**Status:** started\n\nKind: docs. Depends on: T-001.\n" })).toEqual([
      'T-002 has unknown status "started"',
    ]);
    expect(problemsIn({ b: "**Status:** in review\n\nKind: docs. Depends on: T-001.\n" })).toEqual([
      "T-002 is in review but is not a gate",
    ]);
  });

  it("AC-F002-1 every task commit updates docs/plan/TASKS.md in the same commit", () => {
    const commits = taskCommits();
    // The history holds task commits, so an empty list means it was not read.
    expect(commits.length).toBeGreaterThan(0);
    for (const commit of commits)
      expect(commit.files, commit.subject).toContain("docs/plan/TASKS.md");
  });

  it("AC-F002-2 a done task has every check ticked and evidence naming each of its checklists", () => {
    const unticked =
      "**Status:** done\n\nKind: setup. Depends on: none.\n\nChecklists: CL-CODE.\n\nDone when:\n\n- [ ] implemented\n\nEvidence:\n\n- CL-CODE: pass.\n";
    expect(problemsIn({ a: unticked })).toEqual(['T-001 is done with "implemented" unticked']);
    const bare =
      "**Status:** done\n\nKind: setup. Depends on: none.\n\nChecklists: CL-CODE.\n\nDone when:\n\n- [x] implemented\n\nEvidence:\n";
    expect(problemsIn({ a: bare })).toEqual([
      "T-001 is done without evidence",
      "T-001 is done without CL-CODE results",
    ]);
  });

  it("AC-F002-2 a task starts only after its dependencies are done", () => {
    const early = "**Status:** in progress\n\nKind: setup. Depends on: none.\n";
    const b = "**Status:** in progress\n\nKind: docs. Depends on: T-001.\n";
    expect(problemsIn({ a: early, b })).toEqual(["T-002 is in progress before T-001 is done"]);
  });

  it("AC-F002-3 a blocked task names an open change request raised for it", () => {
    const blocked = (/** @type {string} */ why) =>
      `**Status:** blocked\n\nKind: docs. Depends on: T-001.\n\n${why}\n`;
    expect(problemsIn({ b: blocked("Blocked: the file is out of scope, see CR-001.") })).toEqual(
      [],
    );
    const message = "T-002 is blocked without naming an open change request for it";
    expect(problemsIn({ b: blocked("Blocked: no reason given.") })).toEqual([message]);
    expect(problemsIn({ b: blocked("Blocked: see CR-002.") })).toEqual([message]);
  });

  it("AC-F002-4 a gate is done, or ticks human approved, only under a person's written approval", () => {
    const b =
      "**Status:** done\n\nKind: docs. Depends on: T-001.\n\nChecklists: CL-DOCS.\n\nDone when:\n\n- [x] documented\n\nEvidence:\n\n- CL-DOCS: pass.\n";
    const gate = (/** @type {string} */ status, /** @type {string} */ approval) =>
      `**Status:** ${status}\n\nKind: gate. Depends on: T-002.\n\nChecklists: CL-GATE.\n\nDone when:\n\n- [x] checklist passed\n- [x] human approved\n\n${approval}Evidence:\n\n- CL-GATE: pass.\n`;
    expect(problemsIn({ b, gate: gate("in review", "") })).toEqual([
      'T-009 ticks "human approved" without a person\'s approval',
    ]);
    expect(problemsIn({ b, gate: gate("done", "") })).toEqual([
      "T-009 is done without a person's approval",
      'T-009 ticks "human approved" without a person\'s approval',
    ]);
    expect(
      problemsIn({ b, gate: gate("done", "Approved by A Person on 2026-12-01.\n\n") }),
    ).toEqual([]);
  });

  it("AC-F002-4 the next phase stays closed until its gate is approved", () => {
    const c = "**Status:** in progress\n\nKind: backend. Depends on: none.\n";
    expect(problemsIn({ c })).toEqual(["T-010 started before gate T-009 was approved"]);
  });

  it("AC-F002-1 AC-F002-2 AC-F002-3 AC-F002-4 docs/plan/TASKS.md keeps every tracking rule today", () => {
    expect(planProblems(tasksText, requestsText)).toEqual([]);
  });
});
