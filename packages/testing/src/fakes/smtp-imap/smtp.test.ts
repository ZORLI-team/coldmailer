import { describe, expect, it } from "vitest";
import { lineClient } from "./fixtures/line-client.ts";
import {
  createFakeMailServers,
  FAKE_SMTP_HOST,
  FAKE_SMTPS_PORT,
  FAKE_SUBMISSION_PORT,
} from "./index.ts";

const SAM = "sam@sender.example";
const DANA = "dana@prospect.example";
const PASSWORD = "fake-app-password";
const plain = (user: string, password: string) => btoa(`\0${user}\0${password}`);

function setup() {
  const servers = createFakeMailServers();
  servers.addAccount({ address: SAM, password: PASSWORD });
  servers.addAccount({ address: DANA, password: "other" });
  return servers;
}

async function signedIn(servers: ReturnType<typeof setup>) {
  const client = lineClient(
    servers.connect({ hostname: FAKE_SMTP_HOST, port: FAKE_SMTPS_PORT }, { secureTransport: "on" }),
  );
  expect(await client.line()).toMatch(/^220 /);
  await client.write("EHLO client.example\r\n");
  const ehlo = await client.until("250 ");
  expect(ehlo.join("\n")).toContain("AUTH PLAIN LOGIN");
  await client.write(`AUTH PLAIN ${plain(SAM, PASSWORD)}\r\n`);
  expect(await client.line()).toMatch(/^235 /);
  return client;
}

describe("the fake SMTP server", () => {
  it("AC-F020-1 refuses plaintext: a TLS port read as plaintext hangs up, 587 wants STARTTLS first", async () => {
    const servers = setup();
    const plainOn465 = lineClient(
      servers.connect(
        { hostname: FAKE_SMTP_HOST, port: FAKE_SMTPS_PORT },
        { secureTransport: "off" },
      ),
    );
    expect(await plainOn465.line()).toBeNull();

    const submission = lineClient(
      servers.connect(
        { hostname: FAKE_SMTP_HOST, port: FAKE_SUBMISSION_PORT },
        { secureTransport: "starttls" },
      ),
    );
    await submission.line();
    await submission.write("EHLO client.example\r\n");
    const before = (await submission.until("250 ")).join("\n");
    expect(before).toContain("STARTTLS");
    expect(before).not.toContain("AUTH");
    await submission.write(`AUTH PLAIN ${plain(SAM, PASSWORD)}\r\n`);
    expect(await submission.line()).toMatch(/^530 /);
    expect(servers.insecureConnections()).toBe(2);

    await submission.write("STARTTLS\r\n");
    expect(await submission.line()).toMatch(/^220 /);
    submission.startTls();
    await submission.write("EHLO client.example\r\n");
    expect((await submission.until("250 ")).join("\n")).toContain("AUTH PLAIN LOGIN");
    await submission.write(`AUTH PLAIN ${plain(SAM, PASSWORD)}\r\n`);
    expect(await submission.line()).toMatch(/^235 /);
    expect(servers.connections.map((c) => [c.port, c.secureTransport, c.upgraded])).toEqual([
      [FAKE_SMTPS_PORT, "off", false],
      [FAKE_SUBMISSION_PORT, "starttls", true],
    ]);
  });

  it("accepts a message from the signed-in address, unstuffs dots and delivers to local recipients", async () => {
    const servers = setup();
    const client = await signedIn(servers);
    await client.write(`MAIL FROM:<${SAM}>\r\n`);
    expect(await client.line()).toMatch(/^250 /);
    await client.write(`RCPT TO:<${DANA}>\r\n`);
    expect(await client.line()).toMatch(/^250 /);
    await client.write("DATA\r\n");
    expect(await client.line()).toMatch(/^354 /);
    await client.write(
      `From: ${SAM}\r\nTo: ${DANA}\r\nSubject: Hi\r\nMessage-ID: <s1@sender.example>\r\n\r\n..leading dot\r\n.\r\n`,
    );
    expect(await client.line()).toMatch(/^250 /);
    await client.write("QUIT\r\n");
    expect(await client.line()).toMatch(/^221 /);
    const [submission] = servers.submissions(SAM);
    expect(submission?.recipients).toEqual([DANA]);
    expect(submission?.raw).toContain("\r\n.leading dot\r\n");
    expect(servers.folder(DANA, "INBOX").messages).toHaveLength(1);
    expect(servers.folder(SAM, "Sent").messages).toEqual([]);
  });

  it("refuses a wrong password, another sender, and plays scripted failures", async () => {
    const servers = setup();
    const wrong = lineClient(
      servers.connect(
        { hostname: FAKE_SMTP_HOST, port: FAKE_SMTPS_PORT },
        { secureTransport: "on" },
      ),
    );
    await wrong.line();
    await wrong.write("EHLO x\r\n");
    await wrong.until("250 ");
    await wrong.write("AUTH LOGIN\r\n");
    expect(await wrong.line()).toBe("334 VXNlcm5hbWU6");
    await wrong.write(`${btoa(SAM)}\r\n`);
    expect(await wrong.line()).toBe("334 UGFzc3dvcmQ6");
    await wrong.write(`${btoa("nope")}\r\n`);
    expect(await wrong.line()).toMatch(/^535 /);

    const client = await signedIn(servers);
    await client.write(`MAIL FROM:<${DANA}>\r\n`);
    expect(await client.line()).toMatch(/^553 /);
    servers.failNext("smtp", "rate_limited");
    await client.write(`MAIL FROM:<${SAM}>\r\n`);
    expect(await client.line()).toMatch(/^450 /);
    await client.write(`MAIL FROM:<${SAM}>\r\n`);
    await client.line();
    servers.failNext("smtp", "reject_recipient");
    await client.write(`RCPT TO:<${DANA}>\r\n`);
    expect(await client.line()).toMatch(/^550 /);

    servers.failNext("smtp", "unavailable");
    const turnedAway = lineClient(
      servers.connect(
        { hostname: FAKE_SMTP_HOST, port: FAKE_SMTPS_PORT },
        { secureTransport: "on" },
      ),
    );
    expect(await turnedAway.line()).toMatch(/^421 /);
    expect(await turnedAway.line()).toBeNull();
  });

  it("answers only its own host and ports: anything else fails to open", async () => {
    const servers = setup();
    const socket = servers.connect(
      { hostname: "smtp.gmail.com", port: FAKE_SMTPS_PORT },
      { secureTransport: "on" },
    );
    await expect(socket.opened).rejects.toThrow(/connect failed/);
    const port25 = servers.connect(`${FAKE_SMTP_HOST}:25`, { secureTransport: "on" });
    await expect(port25.opened).rejects.toThrow();
  });
});
