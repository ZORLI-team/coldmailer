// CR-139 (AC-F030-1): in a shared mailbox's thread, a member who sends from
// shared mailboxes takes a free thread or gives back their own, and an
// Owner or Admin assigns anyone; Assigned to me narrows the list.
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { access, SAM, team } from "./fixtures/attributes.ts";
import { API, apiError, installNetwork, json } from "./fixtures/fake-api.ts";
import { inboxRoutes, installSockets, PRIYA, thread, threadView } from "./fixtures/inbox.ts";
import { renderAppAt } from "./fixtures/render-app.tsx";
import { resetSdk, setSdk } from "./fixtures/sdk.ts";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);

for (const name of ["setPointerCapture", "releasePointerCapture", "hasPointerCapture"] as const)
  if (!(name in Element.prototype))
    Object.defineProperty(Element.prototype, name, { value: () => false });

const ACCESS = `GET ${API}/v1/auth/access`;
const ASSIGN = `PUT ${API}/v1/threads/${PRIYA}/assignee`;
const MEMBER = ["threads.read_shared", "drafts.approve", "mailboxes.send_shared"];

beforeEach(() => {
  resetSdk();
  setSdk({ members: team() });
  installSockets();
});

async function who(): Promise<HTMLElement> {
  return screen.findByRole("group", { name: "Who works on this" });
}

describe("a shared thread's assignee", () => {
  it("CR-139 a member takes a free thread", async () => {
    const network = installNetwork(
      inboxRoutes({
        [ACCESS]: access(MEMBER),
        [ASSIGN]: () => json(200, { threadId: PRIYA, assignedTo: "u1", assignedAt: 1 }),
      }),
    );
    renderAppAt(`/inbox?thread=${PRIYA}`);
    const group = within(await who());
    expect(group.getByText("Nobody is working on this")).toBeTruthy();
    await userEvent.click(group.getByRole("button", { name: "Take it" }));
    await waitFor(() => {
      expect(network.sent(ASSIGN)[0]?.body).toEqual({ userId: "u1" });
    });
  });

  it("CR-139 says who works it, and the member gives back their own", async () => {
    const view = threadView();
    const network = installNetwork(
      inboxRoutes({
        [ACCESS]: access(MEMBER),
        [`GET ${API}/v1/threads/${PRIYA}`]: () =>
          json(200, { ...view, thread: { ...view.thread, assignedTo: "u1" } }),
        [ASSIGN]: () => json(200, { threadId: PRIYA, assignedTo: null, assignedAt: null }),
      }),
    );
    renderAppAt(`/inbox?thread=${PRIYA}`);
    const group = within(await who());
    expect(group.getByText("Assigned to you")).toBeTruthy();
    await userEvent.click(group.getByRole("button", { name: "Give back" }));
    await waitFor(() => {
      expect(network.sent(ASSIGN)[0]?.body).toEqual({ userId: null });
    });
  });

  it("CR-139 an admin assigns a teammate, and a refusal is explained", async () => {
    const network = installNetwork(
      inboxRoutes({
        [ACCESS]: access([...MEMBER, "ownership.manage"]),
        [ASSIGN]: () => apiError(403, "inbox.assign_not_allowed"),
      }),
    );
    renderAppAt(`/inbox?thread=${PRIYA}`);
    const group = within(await who());
    await userEvent.click(group.getByRole("combobox", { name: "Assign to" }));
    await userEvent.click(await screen.findByRole("option", { name: "Sam Seller" }));
    await waitFor(() => {
      expect(network.sent(ASSIGN)[0]?.body).toEqual({ userId: SAM });
    });
    expect(
      await group.findByText(
        "Someone else is working on this conversation. An Owner or Admin can give it to you.",
      ),
    ).toBeTruthy();
  });

  it("CR-139 Assigned to me lists only the threads assigned to you", async () => {
    const network = installNetwork(
      inboxRoutes({
        [ACCESS]: access(MEMBER),
        [`GET ${API}/v1/threads?view=all&filter=needs_reply&assigned=me`]: () =>
          json(200, { items: [thread({ assignedTo: "u1" })], next: null, nextCursor: null }),
      }),
    );
    renderAppAt("/inbox");
    await userEvent.click(await screen.findByRole("button", { name: "Assigned to me" }));
    await waitFor(() => {
      expect(
        network.sent(`GET ${API}/v1/threads?view=all&filter=needs_reply&assigned=me`),
      ).toHaveLength(1);
    });
  });

  it("CR-139 shows nothing to people who do not send from shared mailboxes", async () => {
    installNetwork(inboxRoutes({ [ACCESS]: access(["threads.read_shared"]) }));
    renderAppAt(`/inbox?thread=${PRIYA}`);
    expect(within(await who()).queryByRole("button")).toBeNull();
    expect(screen.queryByRole("button", { name: "Assigned to me" })).toBeNull();
  });
});
