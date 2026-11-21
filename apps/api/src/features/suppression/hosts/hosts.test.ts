// T-060: unsubscribe on tracking domains. Cold emails are sent with the one
// send function to the fake SMTP server; their List-Unsubscribe link is read
// from the delivered message and requested on the host it names, through
// the Worker's own `fetch` and host router (F-045). Fake hosts, a fake
// clock and a random MASTER_KEY; no real host is reached and no mail leaves
// this machine.
import { newId, type Id } from "@ce/core/ids";
import { asc, eq, outboxEvents, suppressions, trackingDomains } from "@ce/db";
import PostalMime from "postal-mime";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  activeTrackingDomain,
  API_BASE,
  clock,
  coldEmail,
  db,
  fetchOn,
  masterKey,
  provisionedWorkspace,
  sendContext,
  sentId,
  servers,
  smtpMailbox,
  trackedWorkspace,
  useTracking,
  type TestMailbox,
} from "../../tracking/fixtures/tracking.ts";
import { addressHashOf } from "../address.ts";
import { createUnsubscribeToken, readUnsubscribeToken } from "../token.ts";
import { setUnsubscribeClock } from "../unsubscribe.ts";

useTracking();
let previous: (() => number) | null = null;
beforeAll(() => {
  previous = setUnsubscribeClock(() => clock.now());
});
afterAll(() => {
  if (previous !== null) setUnsubscribeClock(previous);
});

const ONE_CLICK = {
  method: "POST",
  headers: { "content-type": "application/x-www-form-urlencoded" },
  body: "List-Unsubscribe=One-Click",
};
const SCANNERS: Record<string, string>[] = [
  { "user-agent": "Mozilla/5.0 (compatible; Barracuda Sentinel)" },
  { "user-agent": "Microsoft Office/16.0 (Windows NT 10.0; SafeLinks)" },
  { purpose: "prefetch", "sec-purpose": "prefetch" },
];

/** Sends a cold email from `mailbox`; answers its List-Unsubscribe https link and recipient. */
async function sentLink(mailbox: TestMailbox) {
  const message = coldEmail(mailbox);
  const messageId = await sentId(sendContext(), message);
  const raw = servers.submissions(mailbox.address).at(-1)?.raw ?? "";
  const parsed = await PostalMime.parse(raw);
  const header = parsed.headers.find((entry) => entry.key === "list-unsubscribe")?.value ?? "";
  const match = /^<(https:[^>]+)>, <mailto:[^>]+>$/.exec(header);
  return { url: new URL(match?.[1] ?? ""), recipient: message.to[0]?.address ?? "", messageId };
}

async function suppressionOf(address: string) {
  const [row] = await db()
    .forInstance()
    .select(suppressions, { where: eq(suppressions.addressHash, await addressHashOf(address)) });
  return row;
}

async function unsubscribeEvents(workspaceId: Id<"ws">) {
  return (
    await db()
      .forWorkspace(workspaceId)
      .select(outboxEvents, { orderBy: [asc(outboxEvents.occurredAt), asc(outboxEvents.id)] })
  ).filter((event) => event.type === "unsubscribe.received" || event.type === "contact.suppressed");
}

async function setStatus(workspaceId: Id<"ws">, status: "pending" | "active" | "paused") {
  await db().forWorkspace(workspaceId).update(trackingDomains, { status });
}

describe("the unsubscribe link's host", () => {
  it("AC-F023-1 a cold email's List-Unsubscribe is on the workspace's active tracking domain, signed for its recipient", async () => {
    // Link and open tracking off: the unsubscribe link still uses the domain.
    const { workspaceId, mailbox, host } = await trackedWorkspace({ enabled: false });
    const { url, recipient, messageId } = await sentLink(mailbox);
    expect(url.origin).toBe(`https://${host.hostname}`);
    expect(url.pathname).toMatch(/^\/u\/[A-Za-z0-9_.-]+$/);
    expect(await readUnsubscribeToken(masterKey, url.pathname.slice("/u/".length))).toMatchObject({
      workspaceId,
      addressHash: await addressHashOf(recipient),
      messageId,
    });
  });

  it("T-060 without an active tracking domain (none, pending or paused) the link stays on the platform host", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const mailbox = await smtpMailbox(workspaceId);
    expect((await sentLink(mailbox)).url.origin).toBe(API_BASE);
    const host = await activeTrackingDomain(workspaceId);
    await setStatus(workspaceId, "pending");
    expect((await sentLink(mailbox)).url.origin).toBe(API_BASE);
    await setStatus(workspaceId, "paused");
    expect((await sentLink(mailbox)).url.origin).toBe(API_BASE);
    await setStatus(workspaceId, "active");
    expect((await sentLink(mailbox)).url.origin).toBe(`https://${host.hostname}`);
  });
});

describe("/u/ on a tracking host", () => {
  it("AC-F023-2 GET, HEAD and link scanners only show the confirm page, which posts back to the same host", async () => {
    const { workspaceId, mailbox } = await trackedWorkspace({ enabled: false });
    const { url, recipient } = await sentLink(mailbox);
    const page = await fetchOn(url.toString());
    expect(page.status).toBe(200);
    expect(page.headers.get("content-type")).toMatch(/^text\/html/);
    expect(page.headers.get("cache-control")).toBe("no-store");
    expect(page.headers.get("x-robots-tag")).toBe("noindex, nofollow");
    expect(page.headers.get("content-security-policy")).toContain("form-action 'self'");
    const html = await page.text();
    expect(html).toContain("Stop these emails?");
    // No action: the button posts to this very URL, on the tracking host.
    expect(html).toMatch(/<form method="post">.*<button type="submit">Unsubscribe<\/button>/);
    expect(html).not.toContain("<script");
    expect(html).not.toContain(API_BASE);
    for (const headers of SCANNERS)
      expect((await fetchOn(url.toString(), { headers })).status).toBe(200);
    const head = await fetchOn(url.toString(), { method: "HEAD" });
    expect(head.status).toBe(200);
    expect(await head.text()).toBe("");
    expect(await suppressionOf(recipient)).toBeUndefined();
    expect(await unsubscribeEvents(workspaceId)).toEqual([]);
  });

  it("AC-F023-2 a one-click POST on the tracking host suppresses the address at once, everywhere", async () => {
    const { workspaceId, mailbox } = await trackedWorkspace({ enabled: false });
    const { url, recipient, messageId } = await sentLink(mailbox);
    const response = await fetchOn(url.toString(), ONE_CLICK);
    expect(response.status).toBe(200);
    expect(await response.text()).toContain("You are unsubscribed");
    expect(await suppressionOf(recipient)).toMatchObject({
      workspaceId: null,
      reason: "unsubscribed",
      sourceWorkspaceId: workspaceId,
      suppressedAt: clock.now(),
    });
    const addressHash = await addressHashOf(recipient);
    expect((await unsubscribeEvents(workspaceId)).map((event) => event.type)).toEqual([
      "unsubscribe.received",
      "contact.suppressed",
    ]);
    expect((await unsubscribeEvents(workspaceId))[0]?.payload).toEqual({
      addressHash,
      source: "one_click",
      messageId,
    });
    // Again: still the unsubscribed page, nothing more recorded.
    expect((await fetchOn(url.toString(), ONE_CLICK)).status).toBe(200);
    expect(await unsubscribeEvents(workspaceId)).toHaveLength(2);
  });

  it("AC-F023-2 the confirm page's button on the tracking host suppresses and records it as the page", async () => {
    const { workspaceId, mailbox } = await trackedWorkspace({ enabled: false });
    const { url } = await sentLink(mailbox);
    const response = await fetchOn(url.toString(), {
      ...ONE_CLICK,
      body: "List-Unsubscribe=One-Click&confirm=page",
    });
    expect(response.status).toBe(200);
    const [received] = await unsubscribeEvents(workspaceId);
    expect(received?.payload).toMatchObject({ source: "confirm_page" });
  });

  it("AC-F045-2 a tracking host serves only its own workspace's links: foreign, altered and made-up tokens do nothing", async () => {
    const { workspaceId, mailbox, host } = await trackedWorkspace({ enabled: false });
    const { url } = await sentLink(mailbox);
    const token = url.pathname.slice("/u/".length);
    const other = await trackedWorkspace({ enabled: false });
    const foreign = await sentLink(other.mailbox);
    const foreignToken = foreign.url.pathname.slice("/u/".length);
    const madeUp = await createUnsubscribeToken(masterKey, {
      workspaceId: newId("ws"),
      addressHash: await addressHashOf(foreign.recipient),
      messageId: null,
    });
    const attempts = [
      `/u/${foreignToken}`,
      `/u/${madeUp}`,
      `/u/${token.slice(0, -1)}${token.endsWith("A") ? "B" : "A"}`,
      "/u/not-a-token",
      "/u/",
    ];
    for (const path of attempts) {
      for (const init of [{}, ONE_CLICK]) {
        const response = await fetchOn(`https://${host.hostname}${path}`, init);
        expect(response.status, path).toBe(404);
        expect(await response.text(), path).toContain("This unsubscribe link does not work");
      }
    }
    expect(await suppressionOf(foreign.recipient)).toBeUndefined();
    expect(await unsubscribeEvents(workspaceId)).toEqual([]);
    expect(await unsubscribeEvents(other.workspaceId)).toEqual([]);
    // The other workspace's link works on its own host.
    expect((await fetchOn(foreign.url.toString(), ONE_CLICK)).status).toBe(200);
    expect(await suppressionOf(foreign.recipient)).toBeDefined();
  });

  it("T-060 a link already sent keeps working while its domain is paused; other methods are 405", async () => {
    const { workspaceId, mailbox } = await trackedWorkspace({ enabled: false });
    const { url, recipient } = await sentLink(mailbox);
    await setStatus(workspaceId, "paused");
    for (const method of ["PUT", "DELETE", "PATCH"]) {
      const response = await fetchOn(url.toString(), { method });
      expect(response.status, method).toBe(405);
      expect(response.headers.get("allow")).toBe("GET, HEAD, POST");
    }
    expect((await fetchOn(url.toString())).status).toBe(200);
    expect((await fetchOn(url.toString(), ONE_CLICK)).status).toBe(200);
    expect(await suppressionOf(recipient)).toMatchObject({ reason: "unsubscribed" });
  });
});
