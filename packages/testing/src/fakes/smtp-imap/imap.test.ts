import { describe, expect, it } from "vitest";
import { lineClient } from "./fixtures/line-client.ts";
import { createFakeMailServers, FAKE_IMAP_HOST, FAKE_IMAPS_PORT } from "./index.ts";

const SAM = "sam@sender.example";
const PASSWORD = "fake-app-password";

const mail = (id: string, extra = "") =>
  `From: dana@prospect.example\r\nTo: ${SAM}\r\nSubject: Hello ${id}\r\nMessage-ID: <${id}@prospect.example>\r\n${extra}\r\nBody ${id}\r\n`;

function setup() {
  const servers = createFakeMailServers();
  servers.addAccount({ address: SAM, password: PASSWORD });
  return servers;
}

async function session(servers: ReturnType<typeof setup>) {
  const client = lineClient(
    servers.connect({ hostname: FAKE_IMAP_HOST, port: FAKE_IMAPS_PORT }, { secureTransport: "on" }),
  );
  expect(await client.line()).toMatch(/^\* OK /);
  await client.write(`a1 LOGIN "${SAM}" "${PASSWORD}"\r\n`);
  expect(await client.line()).toMatch(/^a1 OK /);
  return client;
}

async function command(client: Awaited<ReturnType<typeof session>>, tag: string, text: string) {
  await client.write(`${tag} ${text}\r\n`);
  return client.until(`${tag} `);
}

describe("the fake IMAP server", () => {
  it("AC-F020-1 speaks only TLS on 993: a plaintext connection is hung up on", async () => {
    const servers = setup();
    const plain = lineClient(
      servers.connect(
        { hostname: FAKE_IMAP_HOST, port: FAKE_IMAPS_PORT },
        { secureTransport: "off" },
      ),
    );
    expect(await plain.line()).toBeNull();
    const starttls = lineClient(
      servers.connect(
        { hostname: FAKE_IMAP_HOST, port: FAKE_IMAPS_PORT },
        { secureTransport: "starttls" },
      ),
    );
    expect(await starttls.line()).toBeNull();
    expect(servers.insecureConnections()).toBe(1);
  });

  it("AC-F020-2 reports UIDVALIDITY and UIDNEXT, and finds messages above the last seen UID", async () => {
    const servers = setup();
    for (const id of ["m1", "m2", "m3"]) await servers.deliver(SAM, mail(id));
    const client = await session(servers);
    const selected = await command(client, "a2", "SELECT INBOX");
    const validity = servers.folder(SAM, "INBOX").uidValidity;
    expect(selected).toContain(`* OK [UIDVALIDITY ${validity}] UIDs valid`);
    expect(selected).toContain("* OK [UIDNEXT 4] Predicted next UID");
    expect(selected).toContain("* 3 EXISTS");
    expect(await command(client, "a3", "UID SEARCH UID 2:*")).toEqual([
      "* SEARCH 2 3",
      "a3 OK SEARCH completed",
    ]);
    // RFC 3501: `*` is the highest UID, so 9:* still matches UID 3; clients drop UIDs at or below the last seen.
    expect((await command(client, "a4", "UID SEARCH UID 9:*"))[0]).toBe("* SEARCH 3");

    servers.changeUidValidity(SAM);
    const again = await command(client, "a5", "EXAMINE INBOX");
    const renewed = servers.folder(SAM, "INBOX").uidValidity;
    expect(renewed).not.toBe(validity);
    expect(again).toContain(`* OK [UIDVALIDITY ${renewed}] UIDs valid`);
    expect(again.at(-1)).toMatch(/^a5 OK \[READ-ONLY\]/);
  });

  it("fetches bodies as literals, and searches headers to find a thread's messages", async () => {
    const servers = setup();
    await servers.deliver(SAM, mail("m1"));
    await servers.deliver(
      SAM,
      mail("m2", "In-Reply-To: <first@sender.example>\r\nReferences: <first@sender.example>\r\n"),
    );
    const client = await session(servers);
    await command(client, "a2", "SELECT INBOX");
    const search = await command(
      client,
      "a3",
      'UID SEARCH OR HEADER References "<first@sender.example>" HEADER Message-ID "<first@sender.example>"',
    );
    expect(search[0]).toBe("* SEARCH 2");
    await client.write("a4 UID FETCH 1 (UID FLAGS INTERNALDATE BODY.PEEK[])\r\n");
    const head = await client.line();
    const raw = mail("m1");
    expect(head).toMatch(
      new RegExp(
        `^\\* 1 FETCH \\(UID 1 FLAGS \\(\\) INTERNALDATE "[^"]+" BODY\\[\\] \\{${raw.length}\\}$`,
      ),
    );
    expect(await client.bytes(raw.length)).toBe(raw);
    expect(await client.until("a4 ")).toEqual([")", "a4 OK FETCH completed"]);
    await client.write("a5 UID FETCH 1:* (BODY.PEEK[HEADER.FIELDS (MESSAGE-ID)])\r\n");
    const fields = await client.until("a5 ");
    expect(fields.join("\n")).toContain("Message-ID: <m1@prospect.example>");
    expect(fields.join("\n")).not.toContain("Subject");
    expect(servers.folder(SAM, "INBOX").messages.map((m) => m.flags)).toEqual([[], []]);
  });

  it("AC-F020-3 APPENDs a sent copy to the Sent folder, answering its UID", async () => {
    const servers = setup();
    const client = await session(servers);
    const listed = await command(client, "a2", 'LIST "" "*"');
    expect(listed).toContain('* LIST (\\HasNoChildren \\Sent) "/" "Sent"');
    const raw =
      "From: sam@sender.example\r\nTo: dana@prospect.example\r\nSubject: Hi\r\nMessage-ID: <s1@sender.example>\r\n\r\nHello\r\n";
    await client.write(`a3 APPEND "Sent" (\\Seen) {${raw.length}}\r\n`);
    expect(await client.line()).toBe("+ Ready for literal data");
    await client.write(`${raw}\r\n`);
    const validity = servers.folder(SAM, "Sent").uidValidity;
    expect(await client.line()).toBe(`a3 OK [APPENDUID ${validity} 1] APPEND completed`);
    expect(servers.folder(SAM, "Sent").messages).toEqual([{ uid: 1, flags: ["\\Seen"], raw }]);
    const status = await command(client, "a4", 'STATUS "Sent" (MESSAGES UIDNEXT UIDVALIDITY)');
    expect(status[0]).toBe(`* STATUS "Sent" (MESSAGES 1 UIDNEXT 2 UIDVALIDITY ${validity})`);
  });

  it("refuses wrong credentials and plays scripted failures", async () => {
    const servers = setup();
    const client = lineClient(
      servers.connect(
        { hostname: FAKE_IMAP_HOST, port: FAKE_IMAPS_PORT },
        { secureTransport: "on" },
      ),
    );
    await client.line();
    await client.write(`a1 AUTHENTICATE PLAIN ${btoa(`\0${SAM}\0wrong`)}\r\n`);
    expect(await client.line()).toMatch(/^a1 NO \[AUTHENTICATIONFAILED\]/);
    await client.write("a2 SELECT INBOX\r\n");
    expect(await client.line()).toBe("a2 BAD Not authenticated");

    const signed = await session(servers);
    servers.failNext("imap", "rate_limited");
    expect(await command(signed, "b1", "SELECT INBOX")).toEqual([
      "b1 NO [LIMIT] Too many requests, try again later",
    ]);
    servers.failNext("imap", "auth");
    const refused = lineClient(
      servers.connect(
        { hostname: FAKE_IMAP_HOST, port: FAKE_IMAPS_PORT },
        { secureTransport: "on" },
      ),
    );
    await refused.line();
    await refused.write(`c1 LOGIN ${SAM} ${PASSWORD}\r\n`);
    expect(await refused.line()).toMatch(/^c1 NO /);
    servers.failNext("imap", "unavailable");
    const away = lineClient(
      servers.connect(
        { hostname: FAKE_IMAP_HOST, port: FAKE_IMAPS_PORT },
        { secureTransport: "on" },
      ),
    );
    expect(await away.line()).toMatch(/^\* BYE \[UNAVAILABLE\]/);
    expect(await away.line()).toBeNull();
  });
});
