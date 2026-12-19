// @ts-check
// T-073: what the round trip reports when staging is not ready or does not
// behave. Preconditions stop the run before any email; a failed stage stops
// the run and names itself; delivery checks fail the result without
// stopping it. Each case is a dry run against the fakes.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { CATCHUP_SYNC_MINUTES } from "@ce/core/constants";
import { runDryRun } from "../dry-run/run-dry.mjs";

/**
 * @param {Parameters<typeof runDryRun>[0]} options
 */
async function outcome(options) {
  const run = await runDryRun(options);
  assert.ok(run.report !== null, run.problems.join("; "));
  const checks = run.report.checks();
  return {
    run,
    ok: run.report.ok(),
    status: Object.fromEntries(checks.map((check) => [check.id, check.status])),
    detail: Object.fromEntries(checks.map((check) => [check.id, check.detail])),
    sent: run.world.gmail.submitted().length,
    text: run.report.text(),
  };
}

describe("preconditions stop the run before anything is sent", () => {
  for (const [name, scenario, failed] of /** @type {const} */ ([
    ["the sender mailbox is not connected", { mailbox: "missing" }, "precondition.mailbox"],
    [
      "the sender mailbox needs reconnecting",
      { mailbox: "reconnect_needed" },
      "precondition.mailbox",
    ],
    ["test mode is off", { testMode: false }, "precondition.test_mode"],
    ["the workspace has no compliance footer", { footer: false }, "precondition.footer"],
    ["no model can run triage and drafting", { modelRuns: false }, "precondition.models"],
    [
      "the refresh token is another account's",
      { prospectIsTestUser: false },
      "precondition.prospect",
    ],
  ])) {
    it(`T-073 ${name}`, async () => {
      const result = await outcome({ scenario });
      assert.equal(result.ok, false);
      assert.equal(result.status[failed], "fail");
      assert.equal(result.sent, 0);
      assert.equal(result.status["flow.sequence"], undefined);
      assert.match(result.text, new RegExp(`failed: ${failed.replace(".", "\\.")}`));
    });
  }

  it("T-073 --enable-test-mode turns test mode on for the sender mailbox, then runs", async () => {
    const result = await outcome({ scenario: { testMode: false }, enableTestMode: true });
    assert.equal(result.ok, true, result.text);
    assert.equal(result.detail["precondition.test_mode"], "turned on by --enable-test-mode");
    const { testMode, mailbox } = result.run.world.state;
    assert.deepEqual(testMode.value, { enabled: true, mailboxIds: [mailbox.id] });
  });

  it("T-073 a person in several workspaces must name one with E2E_WORKSPACE_ID", async () => {
    const extra = (/** @type {Awaited<ReturnType<typeof runDryRun>>["world"]} */ world) => {
      const owner = [...world.buildbase.state.users.values()][0];
      assert.ok(owner);
      return world.buildbase.addMember(
        world.buildbase.addWorkspace({ name: "Other", createdBy: owner._id })._id,
        owner._id,
        "admin",
      );
    };
    const { createDryRunWorld } = await import("../dry-run/world.mjs");
    const world = createDryRunWorld();
    extra(world);
    const { runRoundTrip } = await import("../lib/run.mjs");
    const { readConfig } = await import("../lib/config.mjs");
    const read = readConfig(world.env, { dryRun: true });
    assert.ok(read.ok);
    const report = await runRoundTrip({
      ...world,
      config: read.config,
      enableTestMode: false,
      dryRun: true,
    });
    const session = report.checks().find((check) => check.id === "precondition.session");
    assert.equal(session?.status, "fail");
    assert.match(session?.detail ?? "", /belongs to 2 workspaces; set E2E_WORKSPACE_ID/);
    assert.equal(world.gmail.submitted().length, 0);
  });

  it("T-073 E2E_SESSION_ID signs in with an existing session instead of the hosted page", async () => {
    const { createDryRunWorld } = await import("../dry-run/world.mjs");
    const { runRoundTrip } = await import("../lib/run.mjs");
    const { readConfig } = await import("../lib/config.mjs");
    const world = createDryRunWorld();
    const owner = [...world.buildbase.state.users.values()][0];
    assert.ok(owner);
    const read = readConfig(
      { ...world.env, E2E_SESSION_ID: world.buildbase.signIn(owner._id) },
      { dryRun: true },
    );
    assert.ok(read.ok);
    const hosted = () => Promise.reject(new Error("the hosted page must not open"));
    const report = await runRoundTrip({
      ...world,
      signInPage: hosted,
      config: read.config,
      enableTestMode: false,
      dryRun: true,
    });
    assert.equal(report.ok(), true, report.text());
    assert.match(report.checks()[1]?.detail ?? "", /by session id/);
  });
});

describe("a stage that does not happen fails the run and names itself", () => {
  it("T-073 triage labels the reply something other than interested", async () => {
    const result = await outcome({ scenario: { intent: "question" } });
    assert.equal(result.status["flow.triage"], "fail");
    assert.match(result.detail["flow.triage"] ?? "", /completed, question/);
    assert.equal(result.status["flow.draft"], undefined);
  });

  it("T-073 triage leaves the reply for a person", async () => {
    const result = await outcome({ scenario: { triageStatus: "needs_review" } });
    assert.equal(result.status["flow.triage"], "fail");
    assert.match(result.detail["flow.triage"] ?? "", /needs_review.*low_confidence/);
  });

  it("AC-F032-3 an enrolment that keeps running after the reply fails the stop check once E2E_WAIT_MINUTES pass", async () => {
    const result = await outcome({ scenario: { stopsEnrolment: false } });
    assert.equal(result.ok, false);
    assert.equal(result.status["flow.step_two_cancelled"], "fail");
    assert.match(
      result.detail["flow.step_two_cancelled"] ?? "",
      new RegExp(`still waiting after ${CATCHUP_SYNC_MINUTES * 60} s`),
    );
  });

  it("T-073 E2E_WAIT_MINUTES sets how long each stage waits", async () => {
    const result = await outcome({
      scenario: { stopsEnrolment: false },
      env: { E2E_WAIT_MINUTES: "5" },
    });
    assert.match(result.detail["flow.step_two_cancelled"] ?? "", /still waiting after 300 s/);
  });

  it("T-073 an approved reply that starts a new Gmail thread fails the in-thread check", async () => {
    const result = await outcome({ scenario: { replyInThread: false } });
    assert.equal(result.status["flow.approved_sent"], "pass");
    assert.equal(result.status["flow.answer_in_thread"], "fail");
    assert.equal(result.ok, false);
  });
});

describe("delivery checks fail the result without stopping the run", () => {
  it("T-073 a step 1 without DKIM over List-Unsubscribe", async () => {
    const result = await outcome({ scenario: { dkim: false } });
    assert.equal(result.status["delivery.dkim_covers_unsubscribe"], "fail");
    assert.equal(result.status["delivery.dkim_pass"], "fail");
    assert.equal(result.status["flow.answer_in_thread"], "pass");
    assert.equal(result.ok, false);
  });

  it("T-073 Gmail replacing the Message-ID the API set", async () => {
    const result = await outcome({ scenario: { keepsMessageId: false } });
    assert.equal(result.status["delivery.message_id_kept"], "fail");
    assert.equal(result.ok, false);
  });
});
