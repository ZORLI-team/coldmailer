// T-026: the SMTP and IMAP adapter against the shared mailbox contract
// suite, over the fake SMTP and IMAP servers from @ce/testing (AC-F020-4,
// CL-TEST-03), once with SMTP on 465 (TLS) and once on 587 (STARTTLS).
import { FAKE_SUBMISSION_PORT } from "@ce/testing";
import { describe, it } from "vitest";
import { MAILBOX_CONTRACT_CHECKS, runContractCheck } from "../contract/test/index.ts";
import { smtpImapHarness } from "./fixtures/smtp-imap-world.ts";

describe("SMTP and IMAP mailbox contract", () => {
  for (const check of MAILBOX_CONTRACT_CHECKS)
    it(`AC-F020-4 ${check.id}: ${check.title}`, () => runContractCheck(smtpImapHarness(), check));
});

describe("SMTP and IMAP mailbox contract, SMTP on 587 with STARTTLS", () => {
  for (const check of MAILBOX_CONTRACT_CHECKS)
    it(`AC-F020-4 ${check.id} (587): ${check.title}`, () =>
      runContractCheck(smtpImapHarness({ smtpPort: FAKE_SUBMISSION_PORT }), check));
});
