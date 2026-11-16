// T-026: the SMTP and IMAP adapter's tester is what this server installs for
// connecting SMTP and IMAP mailboxes (CR-041). On local D1, with the real
// tester signing in to the fake SMTP and IMAP servers from @ce/testing
// (no real mail host is reached); fake values only.
import { smtpImapTester } from "@ce/adapters/mail/smtp-imap";
import { createFakeMailServers } from "@ce/testing/fakes/smtp-imap";
import { describe, expect, it } from "vitest";
import { errorOf } from "../../http/fixtures/http.ts";
import {
  member,
  provisionedWorkspace,
  rowsOf,
  send,
  smtpBody,
  useMailboxesApi,
} from "./fixtures/mailboxes-api.ts";
import { mailServerTesters } from "./smtp/tester.ts";

/** What the API registered when it loaded, before the harness puts in its scripted tester. */
const installed = mailServerTesters.get();

useMailboxesApi();

const SMTP = "/v1/mailboxes/smtp";

/** The fake host with one account, and the adapter's tester over it, in place while `run` runs. */
async function withFakeHost(
  run: (
    fake: ReturnType<typeof createFakeMailServers>,
    body: ReturnType<typeof smtpBody>,
  ) => Promise<void>,
): Promise<void> {
  const fake = createFakeMailServers();
  const body = smtpBody({
    smtp: { host: fake.smtpHost, port: 587 },
    imap: { host: fake.imapHost, port: 993 },
  });
  fake.addAccount({ address: body.address, password: body.password });
  const remove = mailServerTesters.define(
    smtpImapTester((address, options) => fake.connect(address, options)),
  );
  try {
    await run(fake, body);
  } finally {
    remove();
  }
}

describe("connecting with the SMTP and IMAP adapter", () => {
  it("AC-F018-3 the API installs the SMTP and IMAP adapter's tester", () => {
    expect(installed).not.toBeNull();
  });

  it("AC-F018-3 AC-F020-1 signs in to both fake servers over TLS before saving the mailbox", async () => {
    await withFakeHost(async (fake, body) => {
      const { workspaceId } = await provisionedWorkspace();
      const response = await send("POST", SMTP, member(workspaceId), body);
      expect(response.status).toBe(201);
      expect(fake.connections.map((c) => [c.port, c.secureTransport, c.upgraded])).toEqual([
        [993, "on", false],
        [587, "starttls", true],
      ]);
      expect(fake.insecureConnections()).toBe(0);
      expect(fake.submissions()).toEqual([]);
      expect((await rowsOf(workspaceId)).mailboxes).toHaveLength(1);
    });
  });

  it("AC-F018-3 a password the fake IMAP server refuses saves nothing and names the server", async () => {
    await withFakeHost(async (_fake, body) => {
      const { workspaceId } = await provisionedWorkspace();
      const wrong = { ...body, password: "not-the-password" };
      const response = await send("POST", SMTP, member(workspaceId), wrong);
      expect(response.status).toBe(422);
      expect(await errorOf(response)).toMatchObject({ details: { server: "imap" } });
      expect((await rowsOf(workspaceId)).mailboxes).toEqual([]);
    });
  });
});
