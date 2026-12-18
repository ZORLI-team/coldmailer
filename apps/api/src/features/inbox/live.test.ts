// T-034: live updates (AC-F028-4): a one-time ticket, the WebSocket held by
// the workspace's WorkspaceLive object, and changes sent only to the open
// inboxes whose member may read the thread's mailbox.
import { VISIBLE_MAILBOX_CACHE_SECONDS } from "@ce/core/constants";
import { createEvent, getEvent } from "@ce/core/events";
import { newId } from "@ce/core/ids";
import { afterEach, describe, expect, it, vi } from "vitest";
import { deliver } from "../../events/fixtures/messages.ts";
import { testRuntime } from "../../events/fixtures/runtime.ts";
import { createHandlerRegistry } from "../../events/registry.ts";
import { useWebhooksApi } from "../../http/routes/webhooks/buildbase/fixtures/webhooks-api.ts";
import { LIVE_RENEW_CLOSE_CODE } from "../../objects/workspace-live/client.ts";
import { HOUR, mailboxOf, T0, team, type Team } from "./fixtures/inbox.ts";
import { consume, storedThread } from "./fixtures/threads.ts";
import { liveNotifier } from "./handlers.ts";
import { setInboxClock } from "./http/index.ts";

const api = useWebhooksApi();
const MS_PER_SECOND = 1000;

afterEach(() => {
  setInboxClock(Date.now);
});

interface Socket {
  messages: unknown[];
  closed: number[];
  socket: WebSocket;
}

async function ticketFor(t: Team, user: Team["member"]) {
  const response = await t.as(user, "/v1/live/tickets", { method: "POST" });
  expect(response.status).toBe(200);
  return await response.json<{ ticket: string; url: string; expiresAt: number }>();
}

async function open(t: Team, user: Team["member"]): Promise<Socket> {
  const { url } = await ticketFor(t, user);
  const response = await api.call(url, null, { headers: { Upgrade: "websocket" } });
  expect(response.status).toBe(101);
  const socket = response.webSocket;
  if (socket === null) throw new Error("no socket");
  socket.accept();
  const opened: Socket = { messages: [], closed: [], socket };
  socket.addEventListener("message", (event) => {
    opened.messages.push(JSON.parse(String(event.data)));
  });
  socket.addEventListener("close", (event) => {
    opened.closed.push(event.code);
  });
  return opened;
}

describe("live updates", () => {
  it("AC-F028-4 open inboxes hear about a changed thread only when they may read its mailbox", async () => {
    const t = await team(api);
    const shared = await mailboxOf(t.workspaceId, t.member, "shared");
    const privateBox = await mailboxOf(t.workspaceId, t.member, "personal");
    const member = await open(t, t.member);
    const reviewer = await open(t, t.reviewer);
    const sharedThread = await storedThread(t.workspaceId, shared, "Shared", [
      { direction: "inbound", from: "ana@fieldnote.co", to: shared.address, at: T0, text: "Hi" },
    ]);
    const privateThread = await storedThread(t.workspaceId, privateBox, "Private", [
      {
        direction: "inbound",
        from: "tom@harbor.co",
        to: privateBox.address,
        at: T0 + HOUR,
        text: "Hi",
      },
    ]);
    await consume([...sharedThread.matched, ...privateThread.matched]);
    // Waits for what arrives instead of a fixed time, which was flaky on a busy runner.
    await vi.waitFor(() => {
      expect(member.messages).toHaveLength(2);
      expect(reviewer.messages.length).toBeGreaterThan(0);
    });
    const changed = (threadId: string, mailboxId: string) => ({
      type: "thread.changed",
      threadId,
      mailboxId,
    });
    expect(member.messages).toEqual([
      changed(sharedThread.threadId, shared.id),
      changed(privateThread.threadId, privateBox.id),
    ]);
    expect(reviewer.messages).toEqual([changed(sharedThread.threadId, shared.id)]);
    member.socket.close();
    reviewer.socket.close();
  });

  it("AC-F028-4 a ticket opens one socket once; without a WebSocket upgrade nothing opens", async () => {
    const t = await team(api);
    const { url } = await ticketFor(t, t.member);
    expect((await api.call(url, null)).status).toBe(426);
    const first = await api.call(url, null, { headers: { Upgrade: "websocket" } });
    expect(first.status).toBe(101);
    first.webSocket?.accept();
    first.webSocket?.close();
    const again = await api.call(url, null, { headers: { Upgrade: "websocket" } });
    expect(again.status).toBe(401);
    expect(
      (await api.call("/v1/live?ticket=nope", null, { headers: { Upgrade: "websocket" } })).status,
    ).toBe(400);
    expect((await api.call("/v1/live/tickets", null, { method: "POST" })).status).toBe(401);
  });

  it("AC-F028-4 CR-123 a socket whose visible mailboxes are older than VISIBLE_MAILBOX_CACHE_SECONDS gets the change, then is asked to renew", async () => {
    const t = await team(api);
    const shared = await mailboxOf(t.workspaceId, t.member, "shared");
    setInboxClock(() => Date.now() - (VISIBLE_MAILBOX_CACHE_SECONDS + 1) * MS_PER_SECOND);
    const stale = await open(t, t.member);
    setInboxClock(Date.now);
    const thread = await storedThread(t.workspaceId, shared, "Shared", [
      { direction: "inbound", from: "ana@fieldnote.co", to: shared.address, at: T0, text: "Hi" },
    ]);
    await consume(thread.matched);
    await vi.waitFor(() => {
      expect(stale.closed).toHaveLength(1);
    });
    // CR-123 PERF-14: the change that finds it stale is still sent before it is closed.
    expect(stale.messages).toHaveLength(1);
    expect(stale.closed).toEqual([LIVE_RENEW_CLOSE_CODE]);
  });

  it("CR-139 an open inbox hears about a new draft at once", async () => {
    const t = await team(api);
    const shared = await mailboxOf(t.workspaceId, t.member, "shared");
    const thread = await storedThread(t.workspaceId, shared, "Shared", [
      { direction: "inbound", from: "ana@fieldnote.co", to: shared.address, at: T0, text: "Hi" },
    ]);
    await consume(thread.matched);
    const member = await open(t, t.member);
    const [matched] = thread.matched;
    if (matched === undefined) throw new Error("no message");
    const payload = matched.payload as { messageId: string };
    const drafted = createEvent(getEvent("draft.created", 1), {
      workspaceId: t.workspaceId,
      correlationId: newId("cor"),
      subject: `thread:${thread.threadId}`,
      payload: {
        draftId: newId("drf"),
        threadId: thread.threadId,
        mailboxId: shared.id,
        messageId: payload.messageId,
        contactId: null,
        companyId: null,
        version: 1,
        status: "needs_approval",
        reason: null,
        cause: "triage",
        failedChecks: [],
      },
    });
    const { runtime } = testRuntime(createHandlerRegistry().on("draft.created", liveNotifier()));
    expect(await deliver(runtime, drafted)).toMatchObject({ acked: true, retried: false });
    await vi.waitFor(() => {
      expect(member.messages).toEqual([
        { type: "thread.changed", threadId: thread.threadId, mailboxId: shared.id },
      ]);
    });
    member.socket.close();
  });

  it("AC-F028-4 CL-EVENT-03 waits for the thread index before telling anyone", async () => {
    const t = await team(api);
    const shared = await mailboxOf(t.workspaceId, t.member, "shared");
    const thread = await storedThread(t.workspaceId, shared, "Shared", [
      { direction: "inbound", from: "ana@fieldnote.co", to: shared.address, at: T0, text: "Hi" },
    ]);
    const { runtime } = testRuntime(createHandlerRegistry().on("thread.matched", liveNotifier()));
    const [event] = thread.matched;
    expect(await deliver(runtime, event)).toMatchObject({ acked: false, retried: true });
  });
});
