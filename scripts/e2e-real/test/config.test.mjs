// @ts-check
// T-073: the variables the round trip reads from the person's shell. Each is
// documented in docs/staging.md, problems name the variable and never its
// value, and the run refuses anything that is not two distinct test users
// on an https API.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { CATCHUP_SYNC_MINUTES } from "@ce/core/constants";
import { DEFAULT_SIGNIN_PORT, readConfig, VARIABLES } from "../lib/config.mjs";

const ROOT = fileURLToPath(new URL("../../..", import.meta.url));
const FULL = Object.freeze({
  E2E_API_URL: "https://coldmailer-api.example.test",
  TEST_SENDER_EMAIL: "Sender@Example.test",
  TEST_PROSPECT_EMAIL: "prospect@example.test",
  TEST_PROSPECT_GOOGLE_CLIENT_ID: "client-id",
  TEST_PROSPECT_GOOGLE_CLIENT_SECRET: "client-secret-value",
  TEST_PROSPECT_GOOGLE_REFRESH_TOKEN: "refresh-token-value",
});

/** The section of docs/staging.md the harness's variables live in. */
function stagingSection() {
  const text = readFileSync(`${ROOT}/docs/staging.md`, "utf8");
  const start = text.indexOf("## Real mailbox round trip");
  assert.ok(start >= 0, "docs/staging.md has a Real mailbox round trip section");
  const end = text.indexOf("\n## ", start + 1);
  return end < 0 ? text.slice(start) : text.slice(start, end);
}

describe("the round trip's variables", () => {
  it("T-073 reads the required variables, lower-cases the addresses and defaults the rest", () => {
    const read = readConfig(FULL, { dryRun: false });
    assert.ok(read.ok);
    assert.equal(read.config.senderEmail, "sender@example.test");
    assert.equal(read.config.signInPort, DEFAULT_SIGNIN_PORT);
    assert.equal(read.config.waitMinutes, CATCHUP_SYNC_MINUTES);
    assert.equal(read.config.sessionId, undefined);
  });

  it("T-073 names every missing variable, never a value", () => {
    const read = readConfig(
      { TEST_PROSPECT_GOOGLE_CLIENT_SECRET: "client-secret-value" },
      { dryRun: false },
    );
    assert.equal(read.ok, false);
    const names = VARIABLES.filter((variable) => variable.required).map(
      (variable) => variable.name,
    );
    for (const name of names.filter((name) => name !== "TEST_PROSPECT_GOOGLE_CLIENT_SECRET"))
      assert.ok(read.problems.includes(`${name} is not set`), name);
    assert.doesNotMatch(read.problems.join(" "), /client-secret-value/);
  });

  it("T-073 refuses one person as both sender and prospect, a plain-http API, and a bad wait", () => {
    const same = readConfig(
      { ...FULL, TEST_PROSPECT_EMAIL: "sender@example.test" },
      { dryRun: false },
    );
    assert.deepEqual(same.ok ? [] : same.problems, [
      "TEST_PROSPECT_EMAIL: the sender and the prospect must be two different test users",
    ]);
    const http = readConfig(
      { ...FULL, E2E_API_URL: "http://coldmailer-api.example.test" },
      { dryRun: false },
    );
    assert.deepEqual(http.ok ? [] : http.problems, ["E2E_API_URL must be an https address"]);
    const wait = readConfig({ ...FULL, E2E_WAIT_MINUTES: "soon" }, { dryRun: false });
    assert.equal(wait.ok, false);
  });

  it("T-073 without its variables the real run stops before any network call and names them", () => {
    const result = spawnSync(process.execPath, ["scripts/e2e-real/roundtrip.mjs"], {
      cwd: ROOT,
      encoding: "utf8",
      env: {
        PATH: process.env["PATH"] ?? "",
        TEST_PROSPECT_GOOGLE_REFRESH_TOKEN: "refresh-token-value",
      },
    });
    assert.equal(result.status, 2);
    assert.match(result.stderr, /E2E_API_URL is not set/);
    assert.match(result.stderr, /docs\/staging\.md/);
    assert.doesNotMatch(result.stderr + result.stdout, /refresh-token-value/);
  });

  it("T-073 docs/staging.md documents every variable the harness reads, and only those", () => {
    const section = stagingSection();
    const documented = new Set(
      section.match(/`((?:E2E|TEST)_[A-Z_]+)`/g)?.map((name) => name.replaceAll("`", "")),
    );
    assert.deepEqual([...documented].sort(), VARIABLES.map((variable) => variable.name).sort());
    assert.match(section, /pnpm e2e:real/);
    assert.match(section, /--dry-run/);
  });
});
