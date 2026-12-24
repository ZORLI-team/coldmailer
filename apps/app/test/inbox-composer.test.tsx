// T-037: the inbox composer in jsdom (F-030): who may approve (AC-F030-1),
// approve with the undo window and undo (AC-F030-2), an edit saved as a new
// version first, a sent reply's difference from the draft (AC-F030-3), and a
// draft that needs input, with rewrite and discard.
import { UNDO_WINDOW_SECONDS } from "@ce/core/constants";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { API, apiError, installNetwork, json } from "./fixtures/fake-api.ts";
import {
  approval,
  draft,
  DRAFT,
  DRAFT_BODY,
  inboxRoutes,
  installSockets,
  PRIYA,
  THREAD_DRAFT,
} from "./fixtures/inbox.ts";
import { renderAppAt } from "./fixtures/render-app.tsx";
import { resetSdk } from "./fixtures/sdk.ts";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);

// jsdom has no pointer capture; the toast's swipe handling asks for it on a click.
for (const name of ["setPointerCapture", "releasePointerCapture", "hasPointerCapture"] as const)
  if (!(name in Element.prototype))
    Object.defineProperty(Element.prototype, name, { value: () => false });

beforeEach(() => {
  resetSdk();
  installSockets();
});

const APPROVE = `POST ${API}/v1/drafts/${DRAFT}/approve`;
const UNDO = `POST ${API}/v1/drafts/${DRAFT}/undo`;
const EDIT = `PUT ${API}/v1/drafts/${DRAFT}/body`;
const REWRITE = `POST ${API}/v1/drafts/${DRAFT}/rewrite`;
const DISCARD = `POST ${API}/v1/drafts/${DRAFT}/discard`;

async function violations(): Promise<string[]> {
  const result = await axe.run(document.body, {
    runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
    rules: { "color-contrast": { enabled: false } },
  });
  return result.violations.map((violation) => violation.id);
}

function openThread(): Promise<HTMLElement> {
  renderAppAt(`/inbox?thread=${PRIYA}`);
  return screen.findByRole("region", {
    name: "Conversation: Chasing 40+ retainer invoices each month",
  });
}

async function composer(): Promise<HTMLElement> {
  return screen.findByRole("form", { name: "Reply" });
}

describe("a holding reply", () => {
  it("CR-185 says that the answer itself is still to come", async () => {
    installNetwork(
      inboxRoutes({ [THREAD_DRAFT]: () => json(200, { draft: draft({ holding: true }) }) }),
    );
    await openThread();
    await composer();
    expect(screen.getByText("A short reply while the answer is written")).toBeTruthy();
  });
});

describe("the composer", () => {
  it("AC-F030-1 a draft you may not approve is read-only and says who can", async () => {
    installNetwork(
      inboxRoutes({ [THREAD_DRAFT]: () => json(200, { draft: draft({ canApprove: false }) }) }),
    );
    await openThread();
    const form = await composer();
    expect(
      within(form).getByText(
        "Only this mailbox's owner, or an admin or reviewer for a shared mailbox, can approve, edit or discard this reply.",
      ),
    ).toBeTruthy();
    expect(within(form).getByRole("button", { name: "Approve and send" })).toHaveProperty(
      "disabled",
      true,
    );
    expect(within(form).getByRole("button", { name: "Discard" })).toHaveProperty("disabled", true);
    expect(within(form).getByLabelText("Reply text")).toHaveProperty("readOnly", true);
  });

  it("AC-F030-2 approving opens the undo window with Undo in the toast, and Undo returns the draft to Needs approval", async () => {
    const held = draft({ status: "approved", approval: approval() });
    const network = installNetwork(
      inboxRoutes({
        [APPROVE]: () => json(200, { draft: held }),
        [UNDO]: () =>
          json(200, { draft: draft({ approval: approval({ state: "undone", undoneBy: "u1" }) }) }),
      }),
    );
    await openThread();
    const form = await composer();
    network.routes[THREAD_DRAFT] = () => json(200, { draft: held });
    await userEvent.click(within(form).getByRole("button", { name: "Approve and send" }));
    await waitFor(() => {
      expect(network.sent(APPROVE)[0]?.body).toEqual({ version: 1 });
    });
    const toast = await screen.findByText(
      `Approved. It sends in ${String(UNDO_WINDOW_SECONDS)} seconds.`,
    );
    const reply = await screen.findByRole("region", { name: "Reply" });
    expect(within(reply).getByText("Approved.")).toBeTruthy();
    expect(within(reply).getByText(/It sends from founder@example.com at/)).toBeTruthy();
    network.routes[THREAD_DRAFT] = () => json(200, { draft: draft() });
    const toastBox = toast.closest("[data-sonner-toast]");
    if (!(toastBox instanceof HTMLElement)) throw new Error("the toast is not shown");
    await userEvent.click(within(toastBox).getByRole("button", { name: "Undo" }));
    await waitFor(() => {
      expect(network.sent(UNDO)).toHaveLength(1);
    });
    expect(await screen.findByText("Undone. The reply is back in Needs approval.")).toBeTruthy();
    expect(within(await composer()).getByRole("button", { name: "Approve and send" })).toBeTruthy();
  });

  it("AC-F030-2 the held reply's own Undo works too, and an edited draft is saved as a new version before approval", async () => {
    const network = installNetwork(
      inboxRoutes({
        [EDIT]: () => json(200, { draft: draft({ version: 2, body: "Hi Priya, yes." }) }),
        [APPROVE]: () =>
          json(200, {
            draft: draft({ version: 2, status: "approved", approval: approval({ version: 2 }) }),
          }),
        [UNDO]: () => json(200, { draft: draft({ version: 2 }) }),
      }),
    );
    await openThread();
    const form = await composer();
    const text = within(form).getByLabelText("Reply text");
    await userEvent.clear(text);
    await userEvent.type(text, "Hi Priya, yes.");
    network.routes[THREAD_DRAFT] = () =>
      json(200, {
        draft: draft({ version: 2, status: "approved", approval: approval({ version: 2 }) }),
      });
    await userEvent.click(within(form).getByRole("button", { name: "Approve and send" }));
    await waitFor(() => {
      expect(network.sent(APPROVE)[0]?.body).toEqual({ version: 2 });
    });
    expect(network.sent(EDIT)[0]?.body).toEqual({ version: 1, body: "Hi Priya, yes." });
    const reply = await screen.findByRole("region", { name: "Reply" });
    await userEvent.click(within(reply).getByRole("button", { name: "Undo" }));
    await waitFor(() => {
      expect(network.sent(UNDO)).toHaveLength(1);
    });
  });

  it("CR-139 an approval that fails after an edit says so, and the edit stays saved", async () => {
    const network = installNetwork(
      inboxRoutes({
        [EDIT]: () => json(200, { draft: draft({ version: 2, body: "Hi Priya, yes." }) }),
        [APPROVE]: () => apiError(409, "draft.version_conflict"),
      }),
    );
    await openThread();
    const form = await composer();
    const text = within(form).getByLabelText("Reply text");
    await userEvent.clear(text);
    await userEvent.type(text, "Hi Priya, yes.");
    network.routes[THREAD_DRAFT] = () =>
      json(200, { draft: draft({ version: 2, body: "Hi Priya, yes." }) });
    await userEvent.click(within(form).getByRole("button", { name: "Approve and send" }));
    expect(
      await screen.findByText(
        "Your edit is saved, but the reply was not approved. Check it and approve it again.",
      ),
    ).toBeTruthy();
    expect(network.sent(APPROVE)[0]?.body).toEqual({ version: 2 });
  });

  it("AC-F030-3 a sent reply shows when it went out and what was changed from the draft", async () => {
    const sentAt = Date.UTC(2026, 10, 5, 10, 0);
    installNetwork(
      inboxRoutes({
        [THREAD_DRAFT]: () =>
          json(200, {
            draft: draft({
              status: "sent",
              version: 2,
              body: "Hi Priya, yes it does.",
              approval: approval({
                state: "sent",
                version: 2,
                edited: true,
                diff: [
                  { op: "same", text: "Hi Priya, " },
                  { op: "removed", text: "Yes, InvoiceBot works with QuickBooks Online." },
                  { op: "added", text: "yes it does." },
                ],
                sentAt,
              }),
            }),
          }),
      }),
    );
    await openThread();
    const reply = await screen.findByRole("region", { name: "Reply" });
    expect(within(reply).getByText("Sent.")).toBeTruthy();
    expect(within(reply).getByText("What you changed from the draft")).toBeTruthy();
    expect(reply.querySelector("del")?.textContent).toBe(
      "Removed: Yes, InvoiceBot works with QuickBooks Online.",
    );
    expect(reply.querySelector("ins")?.textContent).toBe("Added: yes it does.");
    expect(await violations()).toEqual([]);
  });

  it("a draft that failed its checks says which, and your version replaces it; rewrite and discard ask first", async () => {
    const network = installNetwork(
      inboxRoutes({
        [THREAD_DRAFT]: () =>
          json(200, {
            draft: draft({
              status: "needs_input",
              statusReason: "check_failed",
              version: 2,
              failedChecks: ["product_claim_unmatched"],
            }),
          }),
        [EDIT]: () => json(200, { draft: draft({ version: 3 }) }),
        [REWRITE]: () => json(200, { draft: draft({ version: 3 }) }),
        [DISCARD]: () => json(200, { draft: draft({ status: "discarded" }) }),
      }),
    );
    await openThread();
    const form = await composer();
    expect(within(form).getByText("Needs your input.")).toBeTruthy();
    expect(
      within(form).getByText(
        "A claim about your product matches no offer fact or approved answer.",
      ),
    ).toBeTruthy();
    expect(within(form).queryByRole("button", { name: "Approve and send" })).toBeNull();
    await userEvent.click(within(form).getByRole("button", { name: "Use my version" }));
    await waitFor(() => {
      expect(network.sent(EDIT)[0]?.body).toEqual({ version: 2, body: DRAFT_BODY });
    });
    await userEvent.click(within(form).getByRole("button", { name: "Ask for a shorter one" }));
    await waitFor(() => {
      expect(network.sent(REWRITE)[0]?.body).toEqual({
        version: 2,
        instruction: "Make it shorter.",
      });
    });
    await userEvent.click(within(form).getByRole("button", { name: "Ask for changes" }));
    const dialog = await screen.findByRole("dialog", { name: "Ask your agent for changes" });
    await userEvent.type(
      within(dialog).getByLabelText("What should change?"),
      "Mention the Xero sync",
    );
    await userEvent.click(within(dialog).getByRole("button", { name: "Ask for changes" }));
    await waitFor(() => {
      expect(network.sent(REWRITE)[1]?.body).toEqual({
        version: 2,
        instruction: "Mention the Xero sync",
      });
    });
    await userEvent.click(within(form).getByRole("button", { name: "Discard" }));
    const confirm = await screen.findByRole("dialog", { name: "Discard this draft?" });
    await userEvent.click(within(confirm).getByRole("button", { name: "Discard draft" }));
    await waitFor(() => {
      expect(network.sent(DISCARD)[0]?.body).toEqual({ version: 2 });
    });
  });
  it("CR-139 asking for a rewrite of a draft waiting for approval never approves or saves it", async () => {
    const network = installNetwork(
      inboxRoutes({
        [THREAD_DRAFT]: () => json(200, { draft: draft({ status: "needs_approval", version: 2 }) }),
        [APPROVE]: () => json(200, { draft: draft({ status: "approved", version: 2 }) }),
        [EDIT]: () => json(200, { draft: draft({ version: 3 }) }),
        [REWRITE]: () => json(200, { draft: draft({ status: "needs_approval", version: 3 }) }),
      }),
    );
    await openThread();
    const form = await composer();
    await userEvent.click(within(form).getByRole("button", { name: "Ask for changes" }));
    const dialog = await screen.findByRole("dialog", { name: "Ask your agent for changes" });
    await userEvent.type(within(dialog).getByLabelText("What should change?"), "Shorter");
    await userEvent.click(within(dialog).getByRole("button", { name: "Ask for changes" }));
    await waitFor(() => {
      expect(network.sent(REWRITE)[0]?.body).toEqual({ version: 2, instruction: "Shorter" });
    });
    expect(network.sent(APPROVE)).toEqual([]);
    expect(network.sent(EDIT)).toEqual([]);
  });
  it("CR-186 a draft an agent is asked to change says so, with the words and the task, and can still be sent", async () => {
    const taskId = "tsk_01JD0000000000000000000001";
    installNetwork(
      inboxRoutes({
        [THREAD_DRAFT]: () =>
          json(200, { draft: draft({ rewriting: { taskId, instruction: "Mention the pilot" } }) }),
      }),
    );
    await openThread();
    const form = await composer();
    expect(within(form).getByText("Your agent is asked to change this")).toBeTruthy();
    expect(within(form).getByText(/“Mention the pilot”/)).toBeTruthy();
    expect(
      within(form).getByRole("link", { name: "See the task" }).getAttribute("href"),
    ).toContain(taskId);
    expect(within(form).getByRole("button", { name: "Approve and send" })).toBeTruthy();
    expect(await violations()).toEqual([]);
  });
});
