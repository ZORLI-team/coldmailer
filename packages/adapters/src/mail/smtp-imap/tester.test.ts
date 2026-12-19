// T-026: the sign-in test T-023 asks before saving SMTP and IMAP credentials
// (AC-F018-3, CR-041), against the fake host: both servers over TLS, nothing
// read or sent, and the outcome names the server that failed.
import { FAKE_SMTPS_PORT, FAKE_SUBMISSION_PORT } from "@ce/testing";
import { describe, expect, it } from "vitest";
import { PASSWORD, SAM, smtpImapWorld } from "./fixtures/smtp-imap-world.ts";
import { smtpImapTester, type AddressProofRequest, type MailServerTestRequest } from "./tester.ts";

function request(
  world: ReturnType<typeof smtpImapWorld>,
  password = PASSWORD,
): MailServerTestRequest {
  return { address: SAM, username: SAM, password, smtp: world.smtp, imap: world.imap };
}

describe("the SMTP and IMAP sign-in test", () => {
  it("AC-F018-3 AC-F020-1 signs in to both servers over TLS and reads or sends nothing", async () => {
    for (const port of [FAKE_SMTPS_PORT, FAKE_SUBMISSION_PORT]) {
      const world = smtpImapWorld({ smtpPort: port });
      const outcome = await smtpImapTester(world.connect).test(request(world));
      expect(outcome).toEqual({ kind: "ok" });
      expect(world.servers.insecureConnections()).toBe(0);
      expect(world.servers.submissions()).toEqual([]);
      expect(world.servers.folder(SAM, "Sent").messages).toEqual([]);
    }
  });

  it("AC-F018-3 a wrong password is refused at the server that refused it", async () => {
    const world = smtpImapWorld();
    const tester = smtpImapTester(world.connect);
    const outcome = await tester.test(request(world, "not-the-password"));
    expect(outcome).toEqual({ kind: "refused", server: "imap" });
    expect(JSON.stringify(outcome)).not.toContain("not-the-password");
    world.servers.failNext("smtp", "auth");
    expect(await tester.test(request(world))).toEqual({ kind: "refused", server: "smtp" });
  });

  it("AC-F018-3 a server that cannot be reached, or only without TLS, is unreachable", async () => {
    const world = smtpImapWorld();
    const tester = smtpImapTester(world.connect);
    world.servers.failNext("imap", "unavailable");
    expect(await tester.test(request(world))).toEqual({ kind: "unreachable", server: "imap" });
    const elsewhere = { ...request(world), smtp: { ...world.smtp, host: "smtp.nowhere.test" } };
    expect(await tester.test(elsewhere)).toEqual({ kind: "unreachable", server: "smtp" });
    // 465 asked for with STARTTLS: the TLS port hangs up on a plaintext start.
    const mismatched = {
      ...request(world),
      smtp: { ...world.smtp, security: "starttls" as const },
    };
    expect(await tester.test(mismatched)).toEqual({ kind: "unreachable", server: "smtp" });
    expect(world.servers.insecureConnections()).toBe(0);
  });
});

describe("proving the address (CR-139)", () => {
  const noWait = () => Promise.resolve();
  function proof(world: ReturnType<typeof smtpImapWorld>): AddressProofRequest {
    return {
      ...request(world),
      messageId: "check-7f3a@coldmailer.example",
      subject: "Address check",
      text: "Your code is 482913.",
      searches: 3,
      searchDelayMs: 0,
    };
  }

  it("CR-139 sends one check email to the address and finds it in the account's inbox", async () => {
    const world = smtpImapWorld();
    const outcome = await smtpImapTester(world.connect, {}, noWait).prove(proof(world));
    expect(outcome).toEqual({ kind: "found" });
    const [sent] = world.servers.submissions();
    expect(sent).toMatchObject({ from: SAM, recipients: [SAM] });
    expect(sent?.raw).toContain("Message-ID: <check-7f3a@coldmailer.example>");
    expect(sent?.raw).toContain("Your code is 482913.");
    expect(JSON.stringify(outcome)).not.toContain(PASSWORD);
  });

  it("CR-139 a check email that never reaches the inbox is not found, after every search", async () => {
    const world = smtpImapWorld();
    const waits: number[] = [];
    // The host files the check email elsewhere (a filter, or another person's mailbox).
    world.servers.failNext("smtp", "misfile");
    const tester = smtpImapTester(world.connect, {}, (ms) => {
      waits.push(ms);
      return Promise.resolve();
    });
    expect(await tester.prove(proof(world))).toEqual({ kind: "not_found" });
    expect(waits).toHaveLength(3);
  });

  it("CR-144 a Message-ID match without the check email's subject and code is not found", async () => {
    const world = smtpImapWorld();
    const request = proof(world);
    // The real check email goes elsewhere, and the inbox answers the search with
    // a message the IMAP host made up: the same Message-ID, but not the code.
    world.servers.failNext("smtp", "misfile");
    await world.servers.deliver(
      SAM,
      [
        `From: <${SAM}>`,
        `To: <${SAM}>`,
        "Subject: Address check (forged)",
        `Message-ID: <${request.messageId}>`,
        "",
        "No code here.",
        "",
      ].join("\r\n"),
    );
    expect(await smtpImapTester(world.connect, {}, noWait).prove(request)).toEqual({
      kind: "not_found",
    });
  });

  it("CR-139 a refused sign-in is refused, and nothing is sent", async () => {
    const world = smtpImapWorld();
    world.servers.failNext("smtp", "auth");
    const outcome = await smtpImapTester(world.connect, {}, noWait).prove(proof(world));
    expect(outcome).toEqual({ kind: "refused", server: "smtp" });
    expect(world.servers.submissions()).toEqual([]);
  });
});
