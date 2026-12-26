// CR-145 (audit finding R2; AC-F030-1): someone who approves teammates'
// drafts sees the drafts waiting in shared mailboxes and opens each one's
// thread; nobody else sees the list. From a scripted network.
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { access, team } from "./fixtures/attributes.ts";
import { API, installNetwork, json } from "./fixtures/fake-api.ts";
import { DANIEL, id, inboxRoutes, installSockets, MAILBOX } from "./fixtures/inbox.ts";
import { renderAppAt } from "./fixtures/render-app.tsx";
import { resetSdk, setSdk } from "./fixtures/sdk.ts";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);

const ACCESS = `GET ${API}/v1/auth/access`;
const WAITING = `GET ${API}/v1/drafts/waiting`;

const waiting = () =>
  json(200, {
    items: [
      {
        id: id("drf", 9),
        threadId: DANIEL,
        mailboxId: MAILBOX,
        intent: "question",
        version: 1,
        updatedAt: Date.UTC(2026, 10, 17),
      },
    ],
    next: null,
    nextCursor: null,
  });

beforeEach(() => {
  resetSdk();
  setSdk({ members: team() });
  installSockets();
});

describe("drafts waiting for approval", () => {
  it("CR-145 an approver sees what waits in shared mailboxes and opens its thread", async () => {
    installNetwork(
      inboxRoutes({
        [ACCESS]: access(["threads.read_shared", "drafts.approve_shared"]),
        [WAITING]: waiting,
      }),
    );
    renderAppAt("/inbox");
    await userEvent.click(
      await screen.findByText("1 draft in a shared mailbox waits for approval"),
    );
    const list = screen.getByRole("list", { name: "Drafts waiting for approval" });
    expect(list.textContent).toContain("Question reply in founder@example.com");
    const open = screen.getByRole("link", { name: "Open" });
    expect(open.getAttribute("href")).toContain(`thread=${DANIEL}`);
  });

  it("CR-145 someone who does not approve teammates' drafts sees no list, and none is asked for", async () => {
    const network = installNetwork(
      inboxRoutes({ [ACCESS]: access(["threads.read_shared"]), [WAITING]: waiting }),
    );
    renderAppAt("/inbox");
    await screen.findByRole("region", { name: "Conversations" });
    await waitFor(() => {
      expect(network.sent(ACCESS)).not.toHaveLength(0);
    });
    expect(screen.queryByText(/waits for approval/)).toBeNull();
    expect(network.sent(WAITING)).toHaveLength(0);
  });
});
