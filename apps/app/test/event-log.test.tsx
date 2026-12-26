// CR-145 (audit finding R6): Settings: event log in jsdom. Admins read the
// workspace's events and its failed events (dead letters), send one again,
// and follow an event's chain; members are told who can open it. Fake ids
// only; nothing outside is called.
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { API, installNetwork, json, readyRoutes, type Routes } from "./fixtures/fake-api.ts";
import { currentPath, renderAppAt } from "./fixtures/render-app.tsx";
import { resetSdk } from "./fixtures/sdk.ts";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);

beforeEach(() => {
  resetSdk();
});

const ACCESS = `GET ${API}/v1/auth/access`;
const EVENTS = `GET ${API}/v1/events`;
const DEAD = `GET ${API}/v1/dead-letters?status=unresolved`;
const EVENT_ID = "evt_01JD0000000000000000000001";
const LETTER_ID = `${EVENT_ID}:inbox.thread_updater`;
const ARCHIVES = `GET ${API}/v1/events/archives`;
const ARCHIVE_ID = "cor_01JD0000000000000000000009";
const ARCHIVE = `GET ${API}/v1/events/archives/${ARCHIVE_ID}`;
const REPLAY = `POST ${API}/v1/dead-letters/${encodeURIComponent(LETTER_ID)}/replay`;

function event(overrides: Record<string, unknown> = {}) {
  return {
    id: EVENT_ID,
    type: "message.received",
    version: 1,
    occurredAt: "2026-12-18T10:00:00.000Z",
    recordedAt: "2026-12-18T10:00:00.000Z",
    dispatchedAt: "2026-12-18T10:00:01.000Z",
    workspaceId: "wsp_01JD0000000000000000000001",
    subject: "thr_01JD0000000000000000000001",
    actor: null,
    correlationId: "cor_chain_one",
    causationId: null,
    payload: {},
    ...overrides,
  };
}

function letter(overrides: Record<string, unknown> = {}) {
  return {
    id: LETTER_ID,
    eventId: EVENT_ID,
    handler: "inbox.thread_updater",
    eventType: "message.received",
    errorCode: "dependency.unavailable",
    errorMessage: "The database was busy.",
    attempts: 5,
    firstFailedAt: "2026-12-18T10:00:02.000Z",
    lastFailedAt: "2026-12-18T10:30:00.000Z",
    replayedAt: null,
    correlationId: "cor_chain_one",
    replayable: true,
    ...overrides,
  };
}

const access =
  (permissions: string[], role = "admin") =>
  () =>
    json(200, { access: { role, isOwner: false, permissions } });

const page = () => json(200, { items: [event()], next: null, nextCursor: null });

function routes(extra: Routes = {}): Routes {
  return {
    ...readyRoutes(),
    [ACCESS]: access(["events.read", "dead_letters.replay"]),
    [EVENTS]: page,
    [`${EVENTS}?type=message.received`]: page,
    [`${EVENTS}?correlationId=cor_chain_one`]: page,
    [DEAD]: () => json(200, { items: [letter()], next: null, nextCursor: null }),
    [ARCHIVES]: () => json(200, { items: [], nextCursor: null }),
    ...extra,
  };
}

async function violations(): Promise<string[]> {
  const result = await axe.run(document.body, {
    runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
    rules: { "color-contrast": { enabled: false } },
  });
  return result.violations.map((violation) => violation.id);
}

describe("Settings: event log", () => {
  it("CR-145 the settings page leads to the event log", async () => {
    installNetwork(routes());
    renderAppAt("/settings");
    await userEvent.click(await screen.findByRole("link", { name: "Open event log" }));
    await screen.findByRole("heading", { level: 1, name: "Event log" });
    expect(currentPath()).toBe("/settings/events");
  });

  it("CR-145 an admin sends a failed event again", async () => {
    const network = installNetwork(
      routes({
        [REPLAY]: () =>
          json(202, { deadLetter: letter({ replayedAt: "2026-12-18T11:00:00.000Z" }) }),
      }),
    );
    renderAppAt("/settings/events");
    const failed = await screen.findByRole("region", { name: "Failed events" });
    const row = await within(failed).findByRole("row", { name: /inbox\.thread_updater/ });
    expect(within(row).getByText("The database was busy.")).toBeTruthy();
    expect(await violations()).toEqual([]);
    network.routes[DEAD] = () => json(200, { items: [], next: null, nextCursor: null });
    await userEvent.click(
      within(row).getByRole("button", {
        name: "Send message.received to inbox.thread_updater again",
      }),
    );
    await waitFor(() => {
      expect(network.sent(REPLAY)).toHaveLength(1);
    });
    expect(await screen.findByText("The event was sent again.")).toBeTruthy();
    expect(await within(failed).findByText("No failed events")).toBeTruthy();
  });

  it("CR-223 a failed event that cannot be read any more is dismissed", async () => {
    const dismiss = `DELETE ${API}/v1/dead-letters/${encodeURIComponent(LETTER_ID)}`;
    const network = installNetwork(
      routes({
        [DEAD]: () =>
          json(200, { items: [letter({ replayable: false })], next: null, nextCursor: null }),
        [dismiss]: () => new Response(null, { status: 204 }),
      }),
    );
    renderAppAt("/settings/events");
    const failed = await screen.findByRole("region", { name: "Failed events" });
    const button = await within(failed).findByRole("button", {
      name: "Dismiss message.received in inbox.thread_updater",
    });
    network.routes[DEAD] = () => json(200, { items: [], next: null, nextCursor: null });
    await userEvent.click(button);
    await waitFor(() => {
      expect(network.sent(dismiss)).toHaveLength(1);
    });
    expect(await within(failed).findByText("No failed events")).toBeTruthy();
  });

  it("CR-145 events are searched by type, and an event's chain shows the whole chain", async () => {
    const network = installNetwork(routes());
    renderAppAt("/settings/events");
    const list = await screen.findByRole("region", { name: "Events" });
    const form = within(list).getByRole("form", { name: "Search events" });
    await userEvent.click(within(form).getByLabelText("Event type"));
    await userEvent.type(
      await screen.findByRole("combobox", { name: "Search what happened" }),
      "email received",
    );
    await userEvent.click(await screen.findByRole("option", { name: /An email was received/ }));
    await waitFor(() => {
      expect(network.sent(`${EVENTS}?type=message.received`)).toHaveLength(1);
    });
    await userEvent.click(
      await within(list).findByRole("button", {
        name: "cor_chain_one: show the chain for message.received",
      }),
    );
    await waitFor(() => {
      expect(network.sent(`${EVENTS}?correlationId=cor_chain_one`)).toHaveLength(1);
    });
    expect(within(form).getByLabelText<HTMLInputElement>("Chain id").value).toBe("cor_chain_one");
  });

  it("CR-231 events that left the log are read from their files, and a chain within a file", async () => {
    const old = () =>
      json(200, { items: [event({ type: "campaign.launched" })], nextCursor: null });
    const network = installNetwork(
      routes({
        [ARCHIVES]: () =>
          json(200, {
            items: [
              {
                id: ARCHIVE_ID,
                from: "2026-10-01T10:00:00.000Z",
                until: "2026-10-02T10:00:00.000Z",
                events: 1000,
                bytes: 90_000,
              },
            ],
            nextCursor: null,
          }),
        [ARCHIVE]: old,
        [`${ARCHIVE}?correlationId=cor_chain_one`]: old,
      }),
    );
    renderAppAt("/settings/events");
    const older = await screen.findByRole("region", { name: "Events from before" });
    await userEvent.click(await within(older).findByRole("button", { name: /^Show events from/ }));
    await userEvent.click(
      await within(older).findByRole("button", {
        name: "cor_chain_one: show the chain for campaign.launched",
      }),
    );
    await waitFor(() => {
      expect(network.sent(`${ARCHIVE}?correlationId=cor_chain_one`)).toHaveLength(1);
    });
    expect(await violations()).toEqual([]);
    await userEvent.click(within(older).getByRole("button", { name: "Back to the files" }));
    expect(await within(older).findByText("1000")).toBeTruthy();
  });

  it("CR-237 older files are added under the ones shown", async () => {
    const file = (id: string, events: number) => ({
      id,
      from: "2026-10-01T10:00:00.000Z",
      until: "2026-10-02T10:00:00.000Z",
      events,
      bytes: 90_000,
    });
    installNetwork(
      routes({
        [ARCHIVES]: () => json(200, { items: [file(ARCHIVE_ID, 1000)], nextCursor: "before" }),
        [`${ARCHIVES}?cursor=before`]: () =>
          json(200, { items: [file("cor_01JD0000000000000000000008", 777)], nextCursor: null }),
      }),
    );
    renderAppAt("/settings/events");
    const older = await screen.findByRole("region", { name: "Events from before" });
    await userEvent.click(await within(older).findByRole("button", { name: "Older files" }));
    expect(await within(older).findByText("777")).toBeTruthy();
    expect(within(older).getByText("1000")).toBeTruthy();
    expect(within(older).queryByRole("button", { name: "Older files" })).toBeNull();
  });

  it("CR-145 a member without events.read is told who can open the event log; no replay without dead_letters.replay", async () => {
    installNetwork(routes({ [ACCESS]: access([], "member") }));
    const view = renderAppAt("/settings/events");
    expect(
      await screen.findByText(/Only workspace Owners and Admins can read the event log/),
    ).toBeTruthy();
    view.unmount();
    installNetwork(routes({ [ACCESS]: access(["events.read"], "reviewer") }));
    renderAppAt("/settings/events");
    const failed = await screen.findByRole("region", { name: "Failed events" });
    await within(failed).findByRole("row", { name: /inbox\.thread_updater/ });
    expect(within(failed).queryByRole("button", { name: /again/ })).toBeNull();
  });
});
