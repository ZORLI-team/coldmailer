// @ts-check
// T-073: the real round trip's --dry-run, inside `pnpm verify` (root
// `test:workers` runs `pnpm test:e2e-real`). The harness runs exactly as
// against staging, with the fakes of @ce/testing in place of BuildBase,
// both Google test users and the staging API; nothing outside the process
// is reached and no real email is sent.
import { BRAND } from "@ce/brand";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { headerMap, first } from "../lib/headers.mjs";
import { runDryRun } from "../dry-run/run-dry.mjs";
import { DRY_RUN_PEOPLE } from "../dry-run/world.mjs";

const ROOT = fileURLToPath(new URL("../../..", import.meta.url));
const { sender, prospect } = DRY_RUN_PEOPLE;

/** @param {string[]} args */
function cli(args) {
  return spawnSync(process.execPath, ["scripts/e2e-real/roundtrip.mjs", ...args], {
    cwd: ROOT,
    encoding: "utf8",
    env: { PATH: process.env["PATH"] ?? "" },
  });
}

/** @param {Awaited<ReturnType<typeof runDryRun>>} run */
function statuses(run) {
  assert.ok(run.report !== null, run.problems.join("; "));
  return Object.fromEntries(run.report.checks().map((check) => [check.id, check.status]));
}

describe("pnpm e2e:real --dry-run", () => {
  it("T-073 runs the whole round trip against the fakes and passes every check", () => {
    const result = cli(["--dry-run"]);
    assert.equal(result.status, 0, result.stdout + result.stderr);
    assert.match(result.stdout, /DRY RUN against the fakes/);
    assert.match(result.stdout, /Result: PASSED \(25 of 25 checks\)\./);
    assert.doesNotMatch(result.stdout, /FAIL/);
  });

  it("T-073 prints the same report as JSON with --json", () => {
    const result = cli(["--dry-run", "--json"]);
    assert.equal(result.status, 0, result.stderr);
    const report = JSON.parse(result.stdout);
    assert.equal(report.passed, true);
    assert.equal(report.dryRun, true);
    assert.deepEqual(
      report.checks
        .filter((/** @type {{ stage: string }} */ check) => check.stage === "precondition")
        .map((/** @type {{ id: string }} */ check) => check.id),
      [
        "precondition.api",
        "precondition.session",
        "precondition.mailbox",
        "precondition.mailbox_health",
        "precondition.test_mode",
        "precondition.footer",
        "precondition.models",
        "precondition.prospect",
      ],
    );
    for (const key of ["mailbox", "sequence", "enrolment", "thread", "draft"])
      assert.ok(report.records[key], key);
  });

  it("T-073 refuses an unknown option", () => {
    const result = cli(["--dry-run", "--real-prospects"]);
    assert.equal(result.status, 2);
    assert.match(result.stderr, /unknown option --real-prospects/);
  });

  it("AC-F025-2 the prospect's reply, sent with In-Reply-To in step 1's Gmail thread, is stored in the thread step 1 started", async () => {
    const run = await runDryRun();
    assert.equal(statuses(run)["flow.reply_in_thread"], "pass");
    const [thread, ...others] = [...run.world.state.threads.values()];
    assert.equal(others.length, 0);
    assert.ok(thread);
    assert.deepEqual(
      thread.messages.map((message) => message.direction),
      ["outbound", "inbound", "outbound"],
    );
  });

  it("AC-F032-3 the reply stops the enrolment before step 2: the prospect receives step 1 and the approved reply, nothing else", async () => {
    const run = await runDryRun();
    assert.equal(statuses(run)["flow.step_two_cancelled"], "pass");
    const [enrolment] = [...run.world.state.enrolments.values()];
    assert.equal(enrolment?.status, "stopped");
    assert.equal(enrolment?.stepsSent, 1);
    const received = run.world.gmail
      .labelled(prospect, "INBOX")
      .map((raw) => headerMap(raw))
      .filter((headers) => first(headers, "from") === sender);
    assert.equal(received.length, 2);
    assert.match(
      first(received[0] ?? new Map(), "subject"),
      new RegExp(`^${BRAND.name} round trip rt`),
    );
    assert.match(
      first(received[1] ?? new Map(), "subject"),
      new RegExp(`^Re: ${BRAND.name} round trip rt`),
    );
  });

  it("T-073 the prospect only ever emails the sender, and the sender only ever emails the prospect", async () => {
    const run = await runDryRun();
    assert.equal(run.report?.ok(), true);
    for (const raw of run.world.gmail.submitted(prospect))
      assert.equal(first(headerMap(raw), "to"), sender);
    for (const raw of run.world.gmail.submitted(sender))
      assert.match(first(headerMap(raw), "to"), new RegExp(`<?${prospect}>?$`));
  });
});
