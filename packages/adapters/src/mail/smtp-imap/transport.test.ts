// T-026: TLS only (AC-F020-1) and the mail errors the SMTP and IMAP
// servers' answers map onto, against the fake host and scripted servers.
import { AppError } from "@ce/core/errors";
import { FAKE_IMAPS_PORT, FAKE_SUBMISSION_PORT } from "@ce/testing";
import { describe, expect, it } from "vitest";
import { outgoingMail } from "../contract/test/messages.ts";
import type { MailServerAddress } from "../contract/types.ts";
import { createSmtpImapAdapter } from "./adapter.ts";
import { scriptedServer, type ScriptedServer } from "./fixtures/scripted-server.ts";
import { PASSWORD, SAM, smtpImapWorld } from "./fixtures/smtp-imap-world.ts";
import { ImapSession } from "./imap/session.ts";

async function codeOf(call: () => Promise<unknown>): Promise<string | null> {
  try {
    await call();
  } catch (error) {
    return error instanceof AppError ? error.code : "not-an-app-error";
  }
  return null;
}

const SCRIPTED_SMTP: MailServerAddress = {
  host: "smtp.scripted.test",
  port: FAKE_SUBMISSION_PORT,
  security: "starttls",
};
const SCRIPTED_IMAP: MailServerAddress = {
  host: "imap.scripted.test",
  port: FAKE_IMAPS_PORT,
  security: "tls",
};

function adapterOver(server: ScriptedServer, smtp = SCRIPTED_SMTP, timeoutMs?: number) {
  return createSmtpImapAdapter(
    {
      mailbox: { id: "mbx_fake", address: SAM },
      config: {},
      credentials: {
        kind: "password",
        username: SAM,
        password: PASSWORD,
        smtp,
        imap: SCRIPTED_IMAP,
      },
      fetch: () => Promise.reject(new Error("not called")),
      connect: server.connect,
      now: () => Date.UTC(2026, 10, 16, 9),
    },
    timeoutMs === undefined ? {} : { timeoutMs },
  );
}

/** An SMTP server on 587 that offers the given EHLO lines and accepts everything. */
function smtpServer(extensions: readonly string[], refused: string | null = null) {
  return scriptedServer("220 smtp.scripted.test ESMTP", (line) => {
    if (line.startsWith("EHLO"))
      return [
        "250-smtp.scripted.test",
        ...extensions.map((e, i) => `250${i === extensions.length - 1 ? " " : "-"}${e}`),
      ];
    if (line === "STARTTLS") return ["220 2.0.0 Ready"];
    if (line === "AUTH LOGIN") return ["334 VXNlcm5hbWU6"];
    if (line === btoa(SAM)) return ["334 UGFzc3dvcmQ6"];
    if (line === btoa(PASSWORD)) return ["235 2.7.0 OK"];
    if (refused !== null && line === `RCPT TO:<${refused}>`) return ["550 5.1.1 No such user"];
    if (line.startsWith("MAIL") || line.startsWith("RCPT") || line === ".") return ["250 OK"];
    if (line === "DATA") return ["354 Go ahead"];
    if (line === "QUIT") return ["221 Bye"];
    return [];
  });
}

describe("TLS only", () => {
  it("AC-F020-1 opens IMAP and SMTP on 465 with TLS from the first byte; never plaintext", async () => {
    const world = smtpImapWorld();
    await world.adapter.verify();
    await world.adapter.send(outgoingMail(SAM));
    expect(world.servers.connections.length).toBeGreaterThan(0);
    expect(world.servers.connections.every((c) => c.secureTransport === "on")).toBe(true);
    expect(world.servers.insecureConnections()).toBe(0);
  });

  it("AC-F020-1 on 587, upgrades with STARTTLS before signing in or sending", async () => {
    const world = smtpImapWorld({ smtpPort: FAKE_SUBMISSION_PORT });
    await world.adapter.send(outgoingMail(SAM));
    const smtp = world.servers.connections.filter((c) => c.port === FAKE_SUBMISSION_PORT);
    expect(smtp).toHaveLength(1);
    expect(smtp[0]).toMatchObject({ secureTransport: "starttls", upgraded: true });
    expect(world.servers.insecureConnections()).toBe(0);
    expect(world.servers.submissions(SAM)).toHaveLength(1);
  });

  it("AC-F020-1 refuses a 587 server that does not offer STARTTLS, before any password or mail", async () => {
    const server = smtpServer(["AUTH PLAIN LOGIN"]);
    const adapter = adapterOver(server);
    expect(await codeOf(() => adapter.send(outgoingMail(SAM)))).toBe("mail.insecure_transport");
    expect(server.written).toEqual(["EHLO trybrightside.example"]);
    expect(server.transports).toEqual(["starttls"]);
  });

  it("AC-F020-1 never asks for an IMAP connection without TLS", async () => {
    const server = scriptedServer("* OK ready", () => []);
    const insecure = { ...SCRIPTED_IMAP, security: "starttls" as const };
    expect(await codeOf(() => ImapSession.open(server.connect, insecure))).toBe(
      "mail.insecure_transport",
    );
    expect(server.transports).toEqual([]);
  });

  it("T-026 signs in with AUTH LOGIN when that is all the server offers, after STARTTLS", async () => {
    const server = smtpServer(["STARTTLS", "AUTH LOGIN"]);
    await adapterOver(server).send(outgoingMail(SAM));
    expect(server.written.slice(0, 6)).toEqual([
      "EHLO trybrightside.example",
      "STARTTLS",
      "EHLO trybrightside.example",
      "AUTH LOGIN",
      btoa(SAM),
      btoa(PASSWORD),
    ]);
    expect(server.written).toContain(`MAIL FROM:<${SAM}>`);
  });
});

describe("the servers' answers as mail errors", () => {
  it("T-026 a refused SMTP sign-in is mail.unauthorized, naming no password", async () => {
    const world = smtpImapWorld();
    world.servers.failNext("smtp", "auth");
    let caught: unknown = null;
    try {
      await world.adapter.send(outgoingMail(SAM));
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(AppError);
    expect((caught as AppError).code).toBe("mail.unauthorized");
    expect(JSON.stringify((caught as AppError).toJSON())).not.toContain(PASSWORD);
    expect((caught as AppError).message).not.toContain(PASSWORD);
  });

  it("T-026 maps SMTP's refusals: recipient rejected, slow down, service unavailable", async () => {
    const world = smtpImapWorld();
    world.servers.failNext("smtp", "reject_recipient");
    expect(await codeOf(() => world.adapter.send(outgoingMail(SAM)))).toBe("mail.rejected");
    world.servers.failNext("smtp", "rate_limited");
    expect(await codeOf(() => world.adapter.send(outgoingMail(SAM)))).toBe("mail.rate_limited");
    world.servers.failNext("smtp", "unavailable");
    expect(await codeOf(() => world.adapter.send(outgoingMail(SAM)))).toBe("mail.unavailable");
    expect(world.servers.submissions(SAM)).toEqual([]);
  });

  it("CR-220 a copied address the server refuses is left out; one written to fails the send", async () => {
    const gone = "gone@prospect.example";
    const server = smtpServer(["STARTTLS", "AUTH LOGIN"], gone);
    const adapter = adapterOver(server);
    await adapter.send(outgoingMail(SAM, { cc: [{ address: gone, name: null }] }));
    expect(server.written).toContain("DATA");
    const refused = outgoingMail(SAM, { to: [{ address: gone, name: null }] });
    expect(await codeOf(() => adapter.send(refused))).toBe("mail.rejected");
  });

  it("T-026 an unknown host, or a server that never answers within the timeout, is mail.unavailable", async () => {
    const world = smtpImapWorld();
    const lost = createSmtpImapAdapter({
      mailbox: { id: "mbx_fake", address: SAM },
      config: {},
      credentials: {
        kind: "password",
        username: SAM,
        password: PASSWORD,
        smtp: world.smtp,
        imap: { ...world.imap, host: "imap.nowhere.test" },
      },
      fetch: () => Promise.reject(new Error("not called")),
      connect: world.connect,
      now: () => world.clock.now(),
    });
    expect(await codeOf(() => lost.currentPosition())).toBe("mail.unavailable");
    const silent = scriptedServer(null, () => []);
    expect(await codeOf(() => adapterOver(silent, SCRIPTED_SMTP, 5).verify())).toBe(
      "mail.unavailable",
    );
  });

  it("T-026 a password IMAP cannot quote goes as a literal; OAuth credentials are refused", async () => {
    const world = smtpImapWorld({ password: "pässwörd 7f3a" });
    await expect(world.adapter.currentPosition()).resolves.toMatch(/^imap1\./);
    const oauth = () =>
      createSmtpImapAdapter({
        mailbox: { id: "mbx_fake", address: SAM },
        config: {},
        credentials: { kind: "oauth", accessToken: () => Promise.resolve("fake-token") },
        fetch: () => Promise.reject(new Error("not called")),
        connect: world.connect,
        now: () => world.clock.now(),
      });
    expect(await codeOf(() => Promise.resolve().then(oauth))).toBe("mail.unauthorized");
  });
});
