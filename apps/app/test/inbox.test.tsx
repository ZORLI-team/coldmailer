// T-037: the inbox's list in jsdom (F-028): one list over the mailboxes you
// may read, newest first and paged (AC-F028-1), filter counts from the
// counters (AC-F028-2), search with operators (AC-F028-3), live updates over
// the workspace's socket (AC-F028-4), saved views, and the loading, empty and
// problem states (CL-UI-04).
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { API, apiError, installNetwork, json } from "./fixtures/fake-api.ts";
import {
  COUNT,
  DANIEL,
  DANIEL_THREAD,
  id,
  inboxRoutes,
  installSockets,
  LIST,
  PRIYA,
  thread,
  TICKET,
} from "./fixtures/inbox.ts";
import { renderAppAt } from "./fixtures/render-app.tsx";
import { resetSdk } from "./fixtures/sdk.ts";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);

beforeEach(() => {
  resetSdk();
});

async function violations(): Promise<string[]> {
  const result = await axe.run(document.body, {
    runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
    rules: { "color-contrast": { enabled: false } },
  });
  return result.violations.map((violation) => violation.id);
}

async function list(): Promise<HTMLElement> {
  return screen.findByRole("region", { name: "Conversations" });
}

describe("the inbox list", () => {
  it("AC-F028-1 lists the threads you may read newest first, and pages to older ones", async () => {
    installSockets();
    const older = thread({ id: id("thr", 9), subject: "An older thread", needsReply: false });
    const next = `1700000000000:${DANIEL}`;
    const network = installNetwork(
      inboxRoutes({
        [LIST]: () => json(200, { items: [thread(), DANIEL_THREAD], next, nextCursor: next }),
        [`${LIST}&cursor=${encodeURIComponent(next)}`]: () =>
          json(200, { items: [older], next: null, nextCursor: null }),
      }),
    );
    renderAppAt("/inbox");
    await screen.findByRole("heading", { level: 1, name: "Inbox" });
    const pane = await list();
    const rows = await within(pane).findAllByRole("link");
    expect(rows.map((row) => row.textContent)).toEqual([
      expect.stringContaining("priya@copperleafdigital.example"),
      expect.stringContaining("daniel@northwind.example"),
    ]);
    expect(rows[0]?.textContent).toContain("Chasing 40+ retainer invoices each month");
    expect(rows[0]?.textContent).toContain("Interested");
    expect(rows[0]?.getAttribute("href")).toBe(`/inbox?thread=${PRIYA}`);
    await userEvent.click(within(pane).getByRole("button", { name: "Show older conversations" }));
    await within(pane).findByText("An older thread");
    expect(network.sent(`${LIST}&cursor=${encodeURIComponent(next)}`)).toHaveLength(1);
    expect(within(pane).queryByRole("button", { name: "Show older conversations" })).toBeNull();
    expect(await violations()).toEqual([]);
  });

  it("CR-204 each thread says where its answer stands", async () => {
    installSockets();
    installNetwork(
      inboxRoutes({
        [LIST]: () =>
          json(200, {
            items: [thread({ reply: "with_agent" }), { ...DANIEL_THREAD, reply: "needs_approval" }],
            next: null,
            nextCursor: null,
          }),
      }),
    );
    renderAppAt("/inbox");
    const rows = await within(await list()).findAllByRole("link");
    expect(rows[0]?.textContent).toContain("Agent is on it");
    expect(rows[1]?.textContent).toContain("Reply to approve");
  });

  it("AC-F028-2 shows each filter's count from the counters, and narrows the list by label and view", async () => {
    installSockets();
    const network = installNetwork(
      inboxRoutes({
        [`GET ${API}/v1/threads?view=all&filter=interested`]: () =>
          json(200, { items: [thread()], next: null, nextCursor: null }),
        [`GET ${API}/v1/threads?view=team&filter=interested`]: () =>
          json(200, { items: [], next: null, nextCursor: null }),
        [`GET ${API}/v1/threads/counts?view=team`]: () =>
          json(200, { counts: { all: 0, needs_reply: 0 } }),
      }),
    );
    renderAppAt("/inbox");
    const pills = await screen.findByRole("group", { name: "Show" });
    await within(pills).findByRole("button", { name: "Needs reply 4" });
    expect(
      within(pills).getByRole("button", { name: "Needs reply 4" }).getAttribute("aria-pressed"),
    ).toBe("true");
    expect(within(pills).getByRole("button", { name: "Question 1" })).toBeTruthy();
    expect(within(pills).queryByRole("button", { name: /Referral/ })).toBeNull();
    await userEvent.click(within(pills).getByRole("button", { name: "Interested 1" }));
    await waitFor(() => {
      expect(network.sent(`GET ${API}/v1/threads?view=all&filter=interested`)).toHaveLength(1);
    });
    expect(window.location.search).toBe("?filter=interested");
    // Counts are read once per view, never recounted from the list.
    expect(network.sent(COUNT)).toHaveLength(1);
    await userEvent.click(screen.getByRole("radio", { name: "Team" }));
    await screen.findByRole("heading", { name: "Nothing in Interested" });
    expect(network.sent(`GET ${API}/v1/threads/counts?view=team`)).toHaveLength(1);
  });

  it("AC-F028-3 searches subjects, people and text with operators, across every label", async () => {
    installSockets();
    const query = "pricing from:priya@copperleafdigital.example";
    const searched = `GET ${API}/v1/search?q=${encodeURIComponent(query).replace(/%20/g, "+")}&view=all&filter=all`;
    const network = installNetwork(
      inboxRoutes({
        [searched]: () => json(200, { items: [thread()], next: null, nextCursor: null }),
      }),
    );
    renderAppAt("/inbox");
    const search = await screen.findByRole("search", { name: "Search conversations" });
    expect(
      within(search).getByText("Narrow it with from:, to:, mailbox: or company:"),
    ).toBeTruthy();
    await userEvent.type(within(search).getByRole("searchbox"), `${query}{Enter}`);
    await waitFor(() => {
      expect(network.sent(searched)).toHaveLength(1);
    });
    expect(
      await within(await list()).findByText("Chasing 40+ retainer invoices each month"),
    ).toBeTruthy();
    network.routes[searched] = () => json(200, { items: [], next: null, nextCursor: null });
    cleanup();
    renderAppAt(`/inbox?q=${encodeURIComponent(query)}&filter=all`);
    expect(await screen.findByRole("heading", { name: `Nothing matches ${query}` })).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Clear search" }));
    await waitFor(() => {
      expect(window.location.search).toBe("?filter=all");
    });
  });

  it("AC-F028-4 refreshes the list when the live socket says a thread changed, and renews its ticket on 4001", async () => {
    const sockets = installSockets();
    const network = installNetwork(inboxRoutes());
    renderAppAt("/inbox");
    await within(await list()).findAllByRole("link");
    await waitFor(() => {
      expect(sockets.opened).toHaveLength(1);
    });
    expect(sockets.opened[0]?.url).toBe("wss://api.test/v1/live?ticket=ticket-1");
    const before = network.sent(LIST).length;
    network.routes[LIST] = () =>
      json(200, {
        items: [thread({ intent: "meeting_request" }), DANIEL_THREAD],
        next: null,
        nextCursor: null,
      });
    sockets.opened[0]?.receive({ type: "thread.changed", threadId: PRIYA, mailboxId: "mbx" });
    expect(await within(await list()).findByText("Meeting request")).toBeTruthy();
    expect(network.sent(LIST).length).toBeGreaterThan(before);
    // Anything else on the socket is ignored.
    sockets.opened[0]?.receive({ type: "something.else" });
    sockets.opened[0]?.close(4001);
    await waitFor(() => {
      expect(sockets.opened).toHaveLength(2);
    });
    expect(network.sent(TICKET)).toHaveLength(2);
  });

  it("saves the view you see under a name, opens a saved view, and removes it", async () => {
    installSockets();
    const saved = {
      name: "Hot leads",
      filters: { view: "all", mailboxId: null, filter: "interested", query: null },
      updatedAt: 1,
    };
    const network = installNetwork(
      inboxRoutes({
        [`PUT ${API}/v1/saved-views/Hot%20leads`]: () => json(200, { view: saved }),
        [`GET ${API}/v1/threads?view=all&filter=interested`]: () =>
          json(200, { items: [thread()], next: null, nextCursor: null }),
        [`DELETE ${API}/v1/saved-views/Hot%20leads`]: () => json(200, { removed: true }),
      }),
    );
    renderAppAt("/inbox");
    await userEvent.click(await screen.findByRole("button", { name: "Saved views" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Save this view" }));
    const dialog = await screen.findByRole("dialog", { name: "Save this view" });
    await userEvent.type(within(dialog).getByLabelText("View name"), "Hot leads");
    await userEvent.click(within(dialog).getByRole("button", { name: "Save view" }));
    await waitFor(() => {
      expect(network.sent(`PUT ${API}/v1/saved-views/Hot%20leads`)[0]?.body).toEqual({
        filters: { view: "all", mailboxId: null, filter: "needs_reply", query: null },
      });
    });
    network.routes[`GET ${API}/v1/saved-views`] = () => json(200, { items: [saved] });
    cleanup();
    renderAppAt("/inbox");
    await userEvent.click(await screen.findByRole("button", { name: "Saved views" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Hot leads" }));
    await waitFor(() => {
      expect(window.location.search).toBe("?filter=interested");
    });
    await userEvent.click(await screen.findByRole("button", { name: "Saved view: Hot leads" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Remove Hot leads" }));
    await waitFor(() => {
      expect(network.sent(`DELETE ${API}/v1/saved-views/Hot%20leads`)).toHaveLength(1);
    });
  });

  it("CR-118 with no mailbox yet, the empty inbox says so and links to connecting one", async () => {
    installSockets();
    installNetwork(
      inboxRoutes({
        [LIST]: () => json(200, { items: [], next: null, nextCursor: null }),
        [`GET ${API}/v1/mailboxes`]: () => json(200, { items: [], next: null, nextCursor: null }),
      }),
    );
    renderAppAt("/inbox");
    await screen.findByRole("heading", { name: "No conversations yet" });
    expect(
      await screen.findByText(
        "Replies land here once you connect a mailbox and its first emails go out.",
      ),
    ).toBeTruthy();
    expect(screen.getByRole("link", { name: "Connect a mailbox" }).getAttribute("href")).toBe(
      "/mailboxes/connect",
    );
    expect(screen.queryByRole("link", { name: "Show all conversations" })).toBeNull();
  });

  it("CL-UI-04 shows loading, the empty state, and a problem when the list cannot load", async () => {
    installSockets();
    const network = installNetwork(
      inboxRoutes({ [LIST]: () => json(200, { items: [], next: null, nextCursor: null }) }),
    );
    renderAppAt("/inbox");
    expect(await screen.findByText("Loading conversations")).toBeTruthy();
    expect(await screen.findByRole("heading", { name: "Nothing in Needs reply" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Pick a conversation" })).toBeTruthy();
    // CR-118: the empty label offers the way on.
    expect(
      (await screen.findByRole("link", { name: "Show all conversations" })).getAttribute("href"),
    ).toBe("/inbox?filter=all");
    network.routes[LIST] = () => apiError(403, "auth.forbidden");
    cleanup();
    renderAppAt("/inbox?filter=needs_reply");
    expect(
      await screen.findByText(/You do not have access to this. Ask a workspace admin/),
    ).toBeTruthy();
  });
});
