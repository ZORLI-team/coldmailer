// T-029: the unsubscribe link and the suppression list on local D1, for
// AC-F023-2, AC-F023-3 and AC-F023-4. A GET, a HEAD and anything a link
// scanner sends only show the confirm page; a POST with a signed token
// suppresses the address at once, for every workspace; the list keeps only
// the address's hash. No mail is sent.
import { newId } from "@ce/core/ids";
import { describe, expect, it } from "vitest";
import { addressHashOf } from "./address.ts";
import { assertNotSuppressed, isSuppressed } from "./check.ts";
import {
  call,
  clock,
  confirmOnPage,
  db,
  logs,
  oneClick,
  recipient,
  suppressContext,
  suppressionEvents,
  suppressionRow,
  tokenFor,
  useSuppressionApi,
} from "./fixtures/suppression-api.ts";
import { suppressAddress } from "./suppress.ts";

useSuppressionApi();

const SCANNERS: Record<string, string>[] = [
  { "User-Agent": "Mozilla/5.0 (compatible; Barracuda Sentinel)" },
  { "User-Agent": "Microsoft Office/16.0 (Windows NT 10.0; SafeLinks)" },
  { Purpose: "prefetch", "Sec-Purpose": "prefetch" },
];

async function codeOf(promise: Promise<unknown>): Promise<string> {
  return promise.then(
    () => "allowed",
    (error: unknown) => (error as { code: string }).code,
  );
}

describe("the unsubscribe link", () => {
  it("AC-F023-2 GET only shows a page with a confirm button; scanners and HEAD never suppress", async () => {
    const workspaceId = newId("ws");
    const address = recipient();
    const token = await tokenFor(workspaceId, address);
    const page = await call(`/u/${token}`);
    expect(page.status).toBe(200);
    expect(page.headers.get("content-type")).toMatch(/^text\/html/);
    expect(page.headers.get("cache-control")).toBe("no-store");
    expect(page.headers.get("x-robots-tag")).toBe("noindex, nofollow");
    expect(page.headers.get("content-security-policy")).toContain("default-src 'none'");
    const html = await page.text();
    expect(html).toContain("Stop these emails?");
    expect(html).toMatch(/<form method="post">.*<button type="submit">Unsubscribe<\/button>/);
    expect(html).not.toContain("<script");
    for (const headers of SCANNERS)
      expect((await call(`/u/${token}`, { headers })).status).toBe(200);
    expect((await call(`/u/${token}`, { method: "HEAD" })).status).toBe(200);
    expect(await suppressionRow(address)).toBeUndefined();
    expect(await suppressionEvents(workspaceId)).toEqual([]);
  });

  it("AC-F023-2 a one-click POST suppresses immediately and records who asked", async () => {
    const workspaceId = newId("ws");
    const address = recipient();
    const messageId = newId("msg");
    const response = await oneClick(await tokenFor(workspaceId, address, messageId));
    expect(response.status).toBe(200);
    expect(await response.text()).toContain("You are unsubscribed");
    const row = await suppressionRow(address);
    expect(row).toMatchObject({
      workspaceId: null,
      reason: "unsubscribed",
      sourceWorkspaceId: workspaceId,
      suppressedAt: clock.now(),
    });
    const addressHash = await addressHashOf(address);
    const events = await suppressionEvents(workspaceId);
    expect(events.map((event) => [event.type, event.payload])).toEqual([
      ["unsubscribe.received", { addressHash, source: "one_click", messageId }],
      ["contact.suppressed", { addressHash, reason: "unsubscribed", contactId: null }],
    ]);
    for (const event of events) {
      expect(event.subject).toBe(`suppression:${addressHash}`);
      expect(event.correlationId).toBe(events[0]?.correlationId);
      expect(JSON.stringify(event)).not.toContain(address);
    }
  });

  it("AC-F023-2 the confirm page's button suppresses; asking again changes nothing", async () => {
    const workspaceId = newId("ws");
    const address = recipient();
    const token = await tokenFor(workspaceId, address, null);
    expect((await confirmOnPage(token)).status).toBe(200);
    const first = await suppressionRow(address);
    clock.advance(60_000);
    for (const again of [
      confirmOnPage(token),
      oneClick(token),
      call(`/u/${token}`, { method: "POST" }),
    ]) {
      const response = await again;
      expect(response.status).toBe(200);
      expect(await response.text()).toContain("You are unsubscribed");
    }
    expect(await suppressionRow(address)).toEqual(first);
    const events = await suppressionEvents(workspaceId);
    expect(events.map((event) => event.type)).toEqual([
      "unsubscribe.received",
      "contact.suppressed",
    ]);
    expect(events[0]?.payload).toMatchObject({ source: "confirm_page", messageId: null });
  });

  it("AC-F023-2 a link that is not ours shows that it does not work and suppresses nothing", async () => {
    const workspaceId = newId("ws");
    const address = recipient();
    const token = await tokenFor(workspaceId, address);
    const at = token.length - 10;
    const tampered = `${token.slice(0, at)}${token[at] === "A" ? "B" : "A"}${token.slice(at + 1)}`;
    for (const bad of [tampered, "not-a-token", "x".repeat(400)]) {
      const shown = await call(`/u/${bad}`);
      expect(shown.status).toBe(404);
      expect(await shown.text()).toContain("This unsubscribe link does not work");
      const posted = await oneClick(bad);
      expect(posted.status).toBe(404);
      expect(await posted.text()).not.toContain("<form");
    }
    expect(await suppressionRow(address)).toBeUndefined();
    expect(await suppressionEvents(workspaceId)).toEqual([]);
    // The log names the refusal, never the token or an address.
    const refused = logs.filter((entry) => entry.line["msg"] === "unsubscribe token refused");
    expect(refused.length).toBeGreaterThan(0);
    expect(JSON.stringify(logs)).not.toContain(token);
  });
});

describe("the suppression list", () => {
  it("AC-F023-3 a suppressed address blocks future sends from every workspace", async () => {
    const [first, second] = [newId("ws"), newId("ws")];
    const address = recipient();
    expect(await codeOf(assertNotSuppressed(db(), address, first))).toBe("allowed");
    await oneClick(await tokenFor(first, address));
    expect(await isSuppressed(db(), address)).toBe(true);
    expect(await isSuppressed(db(), address.toUpperCase())).toBe(true);
    expect(await codeOf(assertNotSuppressed(db(), ` ${address.toUpperCase()} `, first))).toBe(
      "suppression.suppressed",
    );
    // The workspace it came from learns why; another learns only that it came from elsewhere.
    const reasonFor = (workspaceId: string) =>
      assertNotSuppressed(db(), address, workspaceId).catch(
        (error: unknown) => (error as { details?: { reason?: string } }).details?.reason,
      );
    expect(await reasonFor(first)).toBe("unsubscribed");
    expect(await reasonFor(second)).toBe("other_workspace");
    // A link from another workspace's email finds it suppressed already: nothing new.
    expect((await oneClick(await tokenFor(second, address))).status).toBe(200);
    expect(await suppressionEvents(second)).toEqual([]);
    expect(await isSuppressed(db(), recipient())).toBe(false);
  });

  it("AC-F023-3 contact.suppressed, the event that stops every enrolment, is emitted once per address", async () => {
    const workspaceId = newId("ws");
    const address = recipient();
    const context = suppressContext();
    const base = {
      workspaceId,
      contactId: newId("ct"),
      unsubscribe: { source: "reply" as const, messageId: newId("msg") },
      actor: null,
      correlationId: newId("cor"),
    };
    expect(await suppressAddress(context, { ...base, address, reason: "unsubscribed" })).toBe(
      "suppressed",
    );
    expect(await suppressAddress(context, { ...base, address, reason: "bounced" })).toBe(
      "already_suppressed",
    );
    const events = await suppressionEvents(workspaceId);
    expect(events.map((event) => [event.type, event.correlationId])).toEqual([
      ["unsubscribe.received", base.correlationId],
      ["contact.suppressed", base.correlationId],
    ]);
    expect(events[1]?.payload).toMatchObject({ reason: "unsubscribed", contactId: base.contactId });
    expect((await suppressionRow(address))?.reason).toBe("unsubscribed");
  });

  it("AC-F023-4 deleting a person keeps only a hash on the suppression list, which still blocks them", async () => {
    const workspaceId = newId("ws");
    const address = recipient("deleted");
    const outcome = await suppressAddress(suppressContext(), {
      workspaceId,
      address,
      reason: "deleted",
      contactId: newId("ct"),
      unsubscribe: null,
      actor: "usr-admin",
      correlationId: newId("cor"),
    });
    expect(outcome).toBe("suppressed");
    const row = await suppressionRow(address);
    expect(row).toMatchObject({ addressHash: await addressHashOf(address), reason: "deleted" });
    // Nothing kept names the person: the row and the events hold the hash only.
    expect(JSON.stringify(row)).not.toContain(address);
    expect(JSON.stringify(row)).not.toContain("northwind");
    const events = await suppressionEvents(workspaceId);
    expect(events.map((event) => event.type)).toEqual(["contact.suppressed"]);
    expect(JSON.stringify(events)).not.toContain(address);
    // Never re-added: an import or a send asks the check, which refuses the address.
    expect(await isSuppressed(db(), address)).toBe(true);
    expect(await codeOf(assertNotSuppressed(db(), address, workspaceId))).toBe(
      "suppression.suppressed",
    );
  });
});
