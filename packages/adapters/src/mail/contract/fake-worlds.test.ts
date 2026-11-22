import { createFakeGmail, createFakeMailServers } from "@ce/testing";
import { describe, expect, it } from "vitest";
import { gmailControls, mailHostControls } from "./fixtures/fake-worlds.ts";
import { inboundMessage } from "./test/index.ts";

const SAM = "sam@sender.example";

describe("the contract suite's controls over the fakes", () => {
  it("AC-F019-4 drive the fake Gmail: deliver, expire history, fail the next call", async () => {
    const gmail = createFakeGmail();
    gmail.addAccount({ address: SAM });
    const token = gmail.grant(SAM).accessToken;
    const controls = gmailControls(gmail, SAM);
    const call = (path: string) =>
      gmail.fetch(`https://gmail.googleapis.com/gmail/v1/users/me${path}`, {
        headers: { authorization: `Bearer ${token}` },
      });
    const profile = await (await call("/profile")).json<{ historyId: string }>();
    const start = profile.historyId;
    const message = inboundMessage({ to: SAM, subject: "Hello" });
    await controls.deliver(message.raw);
    expect(gmail.findByMessageId(SAM, message.messageId)).not.toBeNull();
    expect(await controls.threadOf(message.messageId)).toEqual(expect.any(String));
    await controls.expireCursors();
    expect((await call(`/history?startHistoryId=${start}`)).status).toBe(404);
    controls.failNext("rate_limited");
    expect((await call("/profile")).status).toBe(429);
    expect(await controls.submitted()).toEqual([]);
    expect(controls.insecureConnections()).toBe(0);
  });

  it("AC-F020-4 drive the fake SMTP and IMAP host: deliver, change UIDVALIDITY, fail the next sign-in", async () => {
    const servers = createFakeMailServers();
    servers.addAccount({ address: SAM, password: "fake-password" });
    const controls = mailHostControls(servers, SAM);
    const validity = servers.folder(SAM, "INBOX").uidValidity;
    await controls.deliver(inboundMessage({ to: SAM, subject: "Hello" }).raw);
    expect(servers.folder(SAM, "INBOX").messages).toHaveLength(1);
    await controls.expireCursors();
    expect(servers.folder(SAM, "INBOX").uidValidity).not.toBe(validity);
    expect(await controls.sentFolder()).toEqual([]);
    expect(await controls.threadOf("<x@y.example>")).toBeNull();
    controls.failNext("unavailable");
    const socket = servers.connect(
      { hostname: servers.imapHost, port: 993 },
      { secureTransport: "on" },
    );
    const reader = socket.readable.getReader();
    const greeting = new TextDecoder().decode((await reader.read()).value);
    expect(greeting).toMatch(/^\* BYE/);
    expect(controls.insecureConnections()).toBe(0);
  });
});
