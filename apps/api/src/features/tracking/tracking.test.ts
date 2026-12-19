// T-058: link and open tracking end to end. Emails are sent with the one
// send function to the fake SMTP server, then their tracking URLs are
// requested on the tracking host through the Worker's own `fetch`. Fake
// hosts, a fake clock and a random MASTER_KEY; no real host is reached.
import { newId } from "@ce/core/ids";
import { describe, expect, it } from "vitest";
import {
  db,
  deliveredText,
  enrolment,
  fetchOn,
  FOLLOW_UP,
  followUp,
  linksOf,
  logs,
  masterKey,
  provisionedWorkspace,
  sendContext,
  sentId,
  servers,
  setTracking,
  smtpMailbox,
  tokensIn,
  trackedWorkspace,
  trackingRowsOf,
  useTracking,
} from "./fixtures/tracking.ts";
import { saveControl } from "./controls.ts";
import { trackOutgoing } from "./outgoing.ts";
import { openToken } from "./token.ts";

useTracking();

function htmlMail(text: string) {
  return {
    messageId: "<m@outreach.example>",
    from: { address: "sam@outreach.example", name: null },
    to: [{ address: "priya@northwind.example", name: null }],
    cc: [],
    subject: "Hi",
    text,
    html: "<html><body><p>Hi Priya</p></body></html>",
    headers: {},
    inReplyTo: null,
    references: [],
    providerThreadId: null,
  };
}

describe("link tracking", () => {
  it("AC-F046-1 links are rewritten to signed tokens; destinations are stored server-side and a click redirects there", async () => {
    const { workspaceId, mailbox, host } = await trackedWorkspace({ clicks: true });
    const messageId = await sentId(sendContext(), followUp(mailbox));
    const text = await deliveredText(mailbox);
    expect(text).not.toContain("brightside.example/case-study");
    expect(text).not.toContain("cal.example");
    const tokens = tokensIn(text, host.hostname, "/c/");
    expect(tokens).toHaveLength(2);
    expect(await linksOf(workspaceId, messageId)).toMatchObject([
      { position: 1, url: "https://brightside.example/case-study" },
      { position: 2, url: "https://cal.example/sam/30min" },
    ]);

    const click = await fetchOn(`https://${host.hostname}/c/${tokens[0] ?? ""}`, {
      headers: { "cf-connecting-ip": "203.0.113.57", "user-agent": "Mozilla/5.0 (Macintosh)" },
    });
    expect(click.status).toBe(302);
    expect(click.headers.get("location")).toBe("https://brightside.example/case-study");
    expect(click.headers.get("cache-control")).toContain("no-store");
    const { rows, events } = await trackingRowsOf(workspaceId);
    expect(rows).toMatchObject([
      { messageId, kind: "click", linkPosition: 1, method: "GET", ipPrefix: "203.0.113.0/24" },
    ]);
    expect(events.map((event) => [event.type, event.id, event.payload])).toEqual([
      ["tracking.click_recorded", rows[0]?.id, { messageId, position: 1, method: "GET" }],
    ]);
    expect(JSON.stringify(events)).not.toContain("203.0.113");
  });

  it("CR-139 a prefetched link is refused and not recorded; following it records the click", async () => {
    const { workspaceId, mailbox, host } = await trackedWorkspace({ clicks: true });
    await sentId(sendContext(), followUp(mailbox));
    const [token = ""] = tokensIn(await deliveredText(mailbox), host.hostname, "/c/");
    const url = `https://${host.hostname}/c/${token}`;
    const agent = { "user-agent": "Mozilla/5.0 (Macintosh)" };
    const prefetches: Record<string, string>[] = [
      { "sec-purpose": "prefetch" },
      { purpose: "prefetch" },
    ];
    for (const prefetch of prefetches) {
      const refused = await fetchOn(url, { headers: { ...agent, ...prefetch } });
      expect(refused.status).toBe(503);
      expect(refused.headers.get("location")).toBeNull();
    }
    expect((await trackingRowsOf(workspaceId)).rows).toEqual([]);
    expect((await fetchOn(url, { headers: agent })).status).toBe(302);
    expect((await trackingRowsOf(workspaceId)).rows).toHaveLength(1);
  });

  it("AC-F046-1 open-redirect attempts fail: no destination is ever read from the request", async () => {
    const { workspaceId, mailbox, host } = await trackedWorkspace({ clicks: true });
    await sentId(sendContext(), followUp(mailbox));
    const [token = ""] = tokensIn(await deliveredText(mailbox), host.hostname, "/c/");
    const [messagePart, , mac] = token.split(".");
    const other = await trackedWorkspace({ clicks: true });
    await sentId(sendContext(), followUp(other.mailbox));
    const [foreign = ""] = tokensIn(await deliveredText(other.mailbox), other.host.hostname, "/c/");

    const withUrl = await fetchOn(
      `https://${host.hostname}/c/${token}?url=https://evil.example&to=https://evil.example`,
    );
    expect(withUrl.headers.get("location")).toBe("https://brightside.example/case-study");
    const attempts = [
      "/c/https://evil.example",
      "/c//evil.example",
      "/c/%2F%2Fevil.example",
      `/c/${messagePart ?? ""}.9.${mac ?? ""}`,
      `/c/${token.slice(0, -1)}${token.endsWith("A") ? "B" : "A"}`,
      `/c/${foreign}`,
      "/c/",
    ];
    for (const path of attempts) {
      const response = await fetchOn(`https://${host.hostname}${path}`);
      expect(response.status, path).toBe(404);
      expect(response.headers.get("location"), path).toBeNull();
    }
    expect((await fetchOn(`https://${host.hostname}/c/${token}`, { method: "POST" })).status).toBe(
      405,
    );
    // The other workspace's token works on its own host only.
    expect((await fetchOn(`https://${other.host.hostname}/c/${foreign}`)).status).toBe(302);
    expect((await trackingRowsOf(workspaceId)).rows).toHaveLength(1);
  });

  it("AC-F046-1 controls: nothing is tracked unless the workspace enables it; the step beats the campaign; untracked links stay", async () => {
    const off = await trackedWorkspace({ enabled: false, clicks: true, opens: true });
    const offId = await sentId(sendContext(), followUp(off.mailbox));
    expect(await deliveredText(off.mailbox)).toContain("https://brightside.example/case-study");
    expect(await linksOf(off.workspaceId, offId)).toEqual([]);

    const { workspaceId, mailbox } = await trackedWorkspace({
      clicks: false,
      untrackedLinks: ["https://cal.example/*"],
    });
    const { enrollmentId, sequenceId, campaignId } = await enrolment(
      workspaceId,
      mailbox.mailboxId,
      {
        address: "priya@northwind.example",
        campaign: true,
      },
    );
    const change = { workspaceId, actor: "usr_owner", correlationId: "cor_test" };
    await saveControl(
      db(),
      change,
      { target: "campaign", targetId: campaignId, version: 0, position: 0 },
      {
        opens: null,
        clicks: true,
        untrackedLinks: [],
      },
    );
    await saveControl(
      db(),
      change,
      { target: "step", targetId: sequenceId, version: 1, position: 3 },
      {
        opens: null,
        clicks: false,
        untrackedLinks: [],
      },
    );
    const step2 = await sentId(sendContext(), followUp(mailbox, `${enrollmentId}:2`));
    expect(await linksOf(workspaceId, step2)).toMatchObject([
      { position: 1, url: "https://brightside.example/case-study" },
    ]);
    expect(await deliveredText(mailbox)).toContain("https://cal.example/sam/30min");
    const step3 = await sentId(sendContext(), followUp(mailbox, `${enrollmentId}:3`));
    expect(await linksOf(workspaceId, step3)).toEqual([]);
    expect(await deliveredText(mailbox)).toContain("https://brightside.example/case-study");
  });

  it("AC-F046-1 replies, workspaces without an active tracking domain and a missing MASTER_KEY send untracked", async () => {
    const { workspaceId, mailbox } = await trackedWorkspace({ clicks: true });
    const reply = await sentId(sendContext(), {
      ...followUp(mailbox),
      purpose: "reply",
      thread: { inReplyTo: "<a@b.example>", references: ["<a@b.example>"], providerThreadId: null },
    });
    expect(await linksOf(workspaceId, reply)).toEqual([]);
    expect(await deliveredText(mailbox)).toContain("https://brightside.example/case-study");

    const mail = htmlMail(FOLLOW_UP);
    const email = {
      workspaceId,
      messageId: newId("msg"),
      purpose: "cold" as const,
      idempotencyKey: "k:1",
      recipient: "priya@northwind.example",
    };
    expect(await trackOutgoing({ ...sendContext(), masterKey: undefined }, email, mail)).toBe(mail);
    expect(await linksOf(workspaceId, email.messageId)).toEqual([]);
    expect(logs.some((line) => line.includes("email sent untracked"))).toBe(true);

    const bare = await provisionedWorkspace();
    const bareMailbox = await smtpMailbox(bare.workspaceId);
    await setTracking(bare.workspaceId, { clicks: true });
    const untracked = await sentId(sendContext(), followUp(bareMailbox));
    expect(await linksOf(bare.workspaceId, untracked)).toEqual([]);
  });
});

describe("open tracking", () => {
  it("AC-F046-2 the open image is only added to steps with an HTML part and tracking on, never for TRACKING_BLOCKED_COUNTRIES", async () => {
    const { workspaceId, mailbox, host } = await trackedWorkspace({ opens: true });
    // A plain-text email (every email today) never carries the image.
    const plain = await sentId(sendContext(), followUp(mailbox));
    const raw = servers.submissions(mailbox.address).at(-1)?.raw ?? "";
    expect(raw).not.toContain("/o/");
    expect(await linksOf(workspaceId, plain)).toEqual([]);

    const context = sendContext();
    const email = (address: string, key: string) => ({
      workspaceId,
      messageId: newId("msg"),
      purpose: "cold" as const,
      idempotencyKey: key,
      recipient: address,
    });
    const us = await enrolment(workspaceId, mailbox.mailboxId, { address: "a@northwind.example" });
    const tracked = await trackOutgoing(
      context,
      email("a@northwind.example", `${us.enrollmentId}:1`),
      htmlMail("Hi"),
    );
    expect(tracked.html).toMatch(new RegExp(`<img src="https://${host.hostname}/o/msg_[^"]+"`));
    expect(tracked.text).toBe("Hi");

    const paris = await enrolment(workspaceId, mailbox.mailboxId, {
      address: "claire@exemple.example",
      timeZone: "Europe/Paris",
    });
    const blocked = await trackOutgoing(
      context,
      email("claire@exemple.example", `${paris.enrollmentId}:1`),
      htmlMail("Hi"),
    );
    expect(blocked.html).toBe("<html><body><p>Hi Priya</p></body></html>");
    const fr = await trackOutgoing(context, email("claire@exemple.fr", "k:1"), htmlMail("Hi"));
    expect(fr.html).not.toContain("<img");

    await setTracking(workspaceId, { opens: false });
    const off = await trackOutgoing(context, email("a@northwind.example", "k:2"), htmlMail("Hi"));
    expect(off.html).not.toContain("<img");
  });

  it("AC-F046-2 the open image records an open and answers a transparent GIF; other tokens are 404", async () => {
    const { workspaceId, mailbox, host } = await trackedWorkspace({ opens: true });
    const messageId = await sentId(sendContext(), followUp(mailbox));
    const token = await openToken(masterKey, workspaceId, messageId);
    const image = await fetchOn(`https://${host.hostname}/o/${token}`, {
      headers: { "cf-connecting-ip": "2001:db8:85a3:8d3:1319:8a2e:370:7348" },
    });
    expect(image.status).toBe(200);
    expect(image.headers.get("content-type")).toBe("image/gif");
    const head = await fetchOn(`https://${host.hostname}/o/${token}`, { method: "HEAD" });
    expect(head.status).toBe(200);
    const unknown = await openToken(masterKey, workspaceId, newId("msg"));
    expect((await fetchOn(`https://${host.hostname}/o/${unknown}`)).status).toBe(404);
    expect((await fetchOn(`https://${host.hostname}/o/${token}x`)).status).toBe(404);
    const { rows, events } = await trackingRowsOf(workspaceId);
    expect(rows).toMatchObject([
      { kind: "open", method: "GET", ipPrefix: "2001:db8:85a3::/48", linkPosition: null },
      { kind: "open", method: "HEAD", ipPrefix: null },
    ]);
    expect(events.map((event) => event.payload)).toEqual([
      { messageId, method: "GET" },
      { messageId, method: "HEAD" },
    ]);
  });
});
