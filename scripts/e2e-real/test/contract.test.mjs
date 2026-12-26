// @ts-check
// T-073: the dry run's stand-in is held to apps/api/openapi.json. These
// cases show the check catches what would let it drift from the real API,
// and the MIME helpers read what the delivery checks need.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  checkRequest,
  checkResponse,
  findOperation,
  loadOpenApi,
  validate,
} from "../dry-run/contract.mjs";
import { addressOf, dkimSignedHeaders, first, headerMap, messageIds } from "../lib/headers.mjs";

const doc = loadOpenApi();
const enrolment = {
  id: "enr_01M7J5MB4CECTVT4AX0AK7KE7B",
  sequenceId: "seq_01M7J5MB48TX700YBYTWWCQ03Z",
  sequenceVersion: 1,
  mailboxId: "mbx_01M7J5MB2V3DXG2PCV9RSXESJM",
  email: "prospect@example.test",
  name: null,
  timeZone: "UTC",
  status: "stopped",
  pauseReason: null,
  resumeAt: null,
  stopReason: "replied",
  stepsSent: 1,
  lastSentAt: 1,
  createdAt: 1,
  endedAt: 2,
  needsALook: false,
  heldBy: null,
  nextAt: null,
};

describe("the stand-in's contract with apps/api/openapi.json", () => {
  it("T-073 accepts an answer of the documented shape", () => {
    assert.deepEqual(validate(doc, { $ref: "#/components/schemas/Enrolment" }, enrolment), []);
  });

  it("T-073 catches a wrong type, an unknown enum value and a missing field", () => {
    const missing = { ...enrolment };
    Reflect.deleteProperty(missing, "stepsSent");
    const problems = validate(
      doc,
      { $ref: "#/components/schemas/Enrolment" },
      { ...missing, status: "cancelled", name: 3 },
    );
    assert.ok(
      problems.some((problem) => problem.startsWith("$.status:")),
      problems.join("\n"),
    );
    assert.ok(
      problems.some((problem) => problem.startsWith("$.name:")),
      problems.join("\n"),
    );
    assert.ok(problems.includes("$.stepsSent: is required"), problems.join("\n"));
  });

  it("T-073 refuses a field the schema closes, and an id of the wrong kind in a path", () => {
    const body = {
      name: "Round trip",
      steps: [{ delayDays: 0, subject: "s", body: "b", extra: true }],
    };
    const request = checkRequest(doc, {
      method: "POST",
      path: "/v1/sequences",
      query: new URLSearchParams(),
      body,
    });
    assert.deepEqual(request.problems, ["body.steps[0].extra: is not allowed"]);
    const wrongId = checkRequest(doc, {
      method: "GET",
      path: "/v1/sequences/enr_01M7J5MB4CECTVT4AX0AK7KE7B/enrollments",
      query: new URLSearchParams(),
      body: undefined,
    });
    assert.equal(wrongId.problems.length, 1);
  });

  it("T-073 matches literal paths before parameters, and refuses a route the API does not have", () => {
    assert.equal(
      findOperation(doc, "GET", "/v1/drafts/waiting")?.operation["operationId"],
      "listWaitingSharedDrafts",
    );
    assert.equal(
      findOperation(doc, "GET", "/v1/mailboxes/health")?.operation["operationId"],
      "getMailboxHealth",
    );
    const unknown = checkRequest(doc, {
      method: "POST",
      path: "/v1/contacts",
      query: new URLSearchParams(),
      body: {},
    });
    assert.equal(unknown.operation, null);
  });

  it("T-073 refuses a status the operation does not answer", () => {
    const found = findOperation(doc, "POST", "/v1/sequences");
    assert.ok(found);
    assert.deepEqual(checkResponse(doc, found.operation, 418, {}), [
      "createSequence does not answer 418",
    ]);
  });
});

describe("reading the headers of a raw message", () => {
  const raw = [
    "From: Sam Sender <Sender@Example.test>",
    "Message-ID: <a@example.test>",
    "References: <a@example.test>",
    " <b@example.test>",
    "DKIM-Signature: v=1; a=rsa-sha256; d=example.test; s=s1;",
    "\th=From:To:Subject:List-Unsubscribe:List-Unsubscribe-Post; bh=x; b=y",
    "",
    "Subject: not a header, the body",
  ].join("\r\n");
  const headers = headerMap(raw);

  it("T-073 unfolds headers, stops at the body and reads addresses and Message-IDs", () => {
    assert.equal(addressOf(first(headers, "from")), "sender@example.test");
    assert.deepEqual(messageIds(first(headers, "references")), [
      "<a@example.test>",
      "<b@example.test>",
    ]);
    assert.equal(first(headers, "subject"), "");
  });

  it("T-073 lists the headers a DKIM signature covers", () => {
    assert.deepEqual(dkimSignedHeaders(first(headers, "dkim-signature")), [
      "from",
      "to",
      "subject",
      "list-unsubscribe",
      "list-unsubscribe-post",
    ]);
  });
});
