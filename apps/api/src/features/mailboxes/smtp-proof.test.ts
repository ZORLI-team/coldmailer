// CR-139: in hosted mode a new SMTP address is proven before it is saved: a
// check email found over IMAP, or the 6-digit code it carries. Self-host
// mode and a reconnect are not checked. On local D1 and KV, with a scripted
// tester standing in for the mail servers.
import { ADDRESS_CHECK_ATTEMPTS_MAX, ADDRESS_CHECK_CODE_MINUTES } from "@ce/core/constants";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { errorOf } from "../../http/fixtures/http.ts";
import { useHostedBilling } from "../../platform/billing/fixtures/hosted.ts";
import {
  member,
  provisionedWorkspace,
  rowsOf,
  send,
  smtpBody,
  tester,
  useMailboxesApi,
} from "./fixtures/mailboxes-api.ts";

useMailboxesApi();
useHostedBilling();

const SMTP = "/v1/mailboxes/smtp";

/** The code in the check email the scripted tester was asked to send. */
function sentCode(index = 0): string {
  const subject = tester.proofs[index]?.subject ?? "";
  const code = /\d{6}/.exec(subject)?.[0];
  if (code === undefined) throw new Error("no check email was sent");
  return code;
}

async function storedChecks(): Promise<string[]> {
  const listed = await env.CACHE.list({ prefix: "address_check:" });
  return Promise.all(listed.keys.map(async (key) => (await env.CACHE.get(key.name)) ?? ""));
}

describe("proving an SMTP address in hosted mode", () => {
  it("CR-139 sends one check email to the address and connects when IMAP finds it", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const body = smtpBody();
    const response = await send("POST", SMTP, member(workspaceId), body);
    expect(response.status).toBe(201);
    expect(tester.proofs).toHaveLength(1);
    const [proof] = tester.proofs;
    expect(proof).toMatchObject({ address: body.address, username: body.address });
    expect(proof?.messageId).toMatch(/^address-check-[0-9a-f-]+@/);
    expect(proof?.text).toContain(sentCode());
    expect(proof?.searches).toBeGreaterThan(0);
    expect(await storedChecks()).toEqual([]);
  });

  it("CR-139 asks for the code when IMAP cannot find it, and connects with the right code", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const as = member(workspaceId);
    const body = smtpBody();
    tester.proofAnswer = { kind: "not_found" };
    const asked = await send("POST", SMTP, as, body);
    expect(asked.status).toBe(409);
    expect(await errorOf(asked)).toMatchObject({
      code: "mailbox.address_unproven",
      details: { codeMinutes: ADDRESS_CHECK_CODE_MINUTES },
    });
    expect((await rowsOf(workspaceId)).mailboxes).toEqual([]);
    const code = sentCode();
    const stored = await storedChecks();
    expect(stored).toHaveLength(1);
    expect(stored.join()).not.toContain(code);

    const wrong = code === "000000" ? "000001" : "000000";
    const refused = await send("POST", SMTP, as, { ...body, verificationCode: wrong });
    expect(refused.status).toBe(422);
    expect(await errorOf(refused)).toMatchObject({
      code: "mailbox.code_invalid",
      details: { attemptsLeft: ADDRESS_CHECK_ATTEMPTS_MAX - 1 },
    });

    const connected = await send("POST", SMTP, as, { ...body, verificationCode: code });
    expect(connected.status).toBe(201);
    expect(tester.proofs).toHaveLength(1);
    expect(await storedChecks()).toEqual([]);
  });

  it("CR-139 a code works for the person and address it was sent for, and only until too many wrong tries", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const as = member(workspaceId);
    const body = smtpBody();
    tester.proofAnswer = { kind: "not_found" };
    await send("POST", SMTP, as, body);
    const code = sentCode();

    const someoneElse = await send("POST", SMTP, member(workspaceId), {
      ...body,
      verificationCode: code,
    });
    expect(await errorOf(someoneElse)).toMatchObject({
      code: "mailbox.code_invalid",
      details: { expired: true },
    });

    const wrong = code === "000000" ? "000001" : "000000";
    for (let tries = 0; tries < ADDRESS_CHECK_ATTEMPTS_MAX; tries += 1)
      await send("POST", SMTP, as, { ...body, verificationCode: wrong });
    const late = await send("POST", SMTP, as, { ...body, verificationCode: code });
    expect(await errorOf(late)).toMatchObject({
      code: "mailbox.code_invalid",
      details: { expired: true },
    });
    expect((await rowsOf(workspaceId)).mailboxes).toEqual([]);
  });

  it("CR-139 a server that refuses the check email saves nothing", async () => {
    const { workspaceId } = await provisionedWorkspace();
    tester.proofAnswer = { kind: "refused", server: "smtp" };
    const refused = await send("POST", SMTP, member(workspaceId), smtpBody());
    expect(await errorOf(refused)).toMatchObject({
      code: "mailbox.credentials_refused",
      details: { server: "smtp" },
    });
    expect((await rowsOf(workspaceId)).mailboxes).toEqual([]);
  });

  it("CR-139 reconnecting an address the workspace has is not checked again", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const as = member(workspaceId);
    const body = smtpBody();
    expect((await send("POST", SMTP, as, body)).status).toBe(201);
    tester.proofAnswer = { kind: "not_found" };
    const again = await send("POST", SMTP, as, body);
    expect(await again.json()).toMatchObject({ reconnected: true });
    expect(tester.proofs).toHaveLength(1);
  });
});
