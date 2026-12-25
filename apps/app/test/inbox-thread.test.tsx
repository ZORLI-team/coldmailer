// T-037: an open thread in jsdom (F-028): the agent's summary and why, the
// messages as letters, the draft and its sources, the label picker, the
// context pane, and the empty and problem states (CL-UI-04).
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { API, apiError, installNetwork, json } from "./fixtures/fake-api.ts";
import {
  DRAFT_BODY,
  inboxRoutes,
  installSockets,
  PRIYA,
  THREAD,
  THREAD_DRAFT,
  threadView,
  triage,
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

describe("an open thread", () => {
  it("shows the agent's read with why, the messages as letters, the draft and the company", async () => {
    installNetwork(inboxRoutes());
    const pane = await openThread();
    expect(within(pane).getByRole("heading", { level: 2 }).textContent).toBe(
      "Chasing 40+ retainer invoices each month",
    );
    expect(within(pane).getByText("Interested.")).toBeTruthy();
    expect(within(pane).getByText(/Asks whether it works with QuickBooks Online/)).toBeTruthy();
    expect(within(pane).getByText("Why Interested?")).toBeTruthy();
    expect(
      within(pane).getByText("Confidence 0.92, above the 0.7 needed to label a reply without you."),
    ).toBeTruthy();
    expect(within(pane).getByText("“Does InvoiceBot work with QuickBooks Online?”")).toBeTruthy();
    const newest = within(pane).getByRole("article", {
      name: "Message from priya@copperleafdigital.example",
    });
    expect(
      within(newest)
        .getByText(/This is timely/)
        .closest(".ce-letter"),
    ).toBeTruthy();
    expect(within(pane).getByText("You")).toBeTruthy();
    const form = await composer();
    expect(within(form).getByText("Reply from founder@example.com")).toBeTruthy();
    expect(within(form).getByLabelText<HTMLTextAreaElement>("Reply text").value).toBe(DRAFT_BODY);
    expect(within(form).getByText("What this draft relies on")).toBeTruthy();
    expect(
      within(form).getByText(
        /“chasing retainer invoices takes two days”, from priya@copperleafdigital.example's message/,
      ),
    ).toBeTruthy();
    expect(
      within(form).getByText("“stops each reminder when a client pays”, from your offer's facts"),
    ).toBeTruthy();
    const company = screen.getByRole("complementary", { name: "Company" });
    expect(
      within(company).getByRole("heading", { name: "copperleafdigital.example" }),
    ).toBeTruthy();
    expect(within(company).getByText("No research saved yet")).toBeTruthy();
    expect(await violations()).toEqual([]);
  });

  it("CR-186 a reply no agent has read yet says so, not that the agent was unsure", async () => {
    installNetwork(
      inboxRoutes({
        [THREAD]: () =>
          json(
            200,
            threadView({
              triage: triage({ status: "needs_review", intent: null, reviewReason: "agent" }),
            }),
          ),
      }),
    );
    const pane = await openThread();
    expect(within(pane).getByText("Waiting for your agent.")).toBeTruthy();
    expect(within(pane).queryByText(/was not sure/)).toBeNull();
    expect(within(pane).queryByText("Why does it need a look?")).toBeNull();
  });

  it("picks the label of a reply that needs a look", async () => {
    const intent = `PUT ${API}/v1/threads/${PRIYA}/intent`;
    const network = installNetwork(
      inboxRoutes({
        [THREAD]: () =>
          json(
            200,
            threadView({
              triage: triage({ status: "needs_review", intent: null, confidence: 0.41 }),
            }),
          ),
        [intent]: () => json(200, { triage: triage({ source: "person", intent: "question" }) }),
      }),
    );
    const pane = await openThread();
    expect(within(pane).getByText("Needs a look.")).toBeTruthy();
    expect(within(pane).getByText(/below the 0.7 needed/)).toBeTruthy();
    within(pane).getByRole("combobox", { name: "Label" }).focus();
    await userEvent.keyboard("{Enter}");
    await userEvent.click(await screen.findByRole("option", { name: "Question" }));
    await waitFor(() => {
      expect(network.sent(intent)[0]?.body).toEqual({ intent: "question" });
    });
    expect(await screen.findByText("Labelled Question.")).toBeTruthy();
  });

  it("CR-139 a label whose actions cannot be taken back asks first", async () => {
    const intent = `PUT ${API}/v1/threads/${PRIYA}/intent`;
    const network = installNetwork(
      inboxRoutes({
        [THREAD]: () =>
          json(
            200,
            threadView({
              triage: triage({ status: "needs_review", intent: null, confidence: 0.41 }),
            }),
          ),
        [intent]: () => json(200, { triage: triage({ source: "person", intent: "unsubscribe" }) }),
      }),
    );
    const pane = await openThread();
    within(pane).getByRole("combobox", { name: "Label" }).focus();
    await userEvent.keyboard("{Enter}");
    await userEvent.click(await screen.findByRole("option", { name: "Unsubscribe" }));
    const dialog = await screen.findByRole("dialog", { name: "Label this reply Unsubscribe?" });
    expect(network.sent(intent)).toEqual([]);
    await userEvent.click(within(dialog).getByRole("button", { name: "Apply label" }));
    await waitFor(() => {
      expect(network.sent(intent)[0]?.body).toEqual({ intent: "unsubscribe" });
    });
  });

  it("CL-UI-04 says when no reply is drafted, and explains a thread that cannot be read", async () => {
    const network = installNetwork(
      inboxRoutes({ [THREAD_DRAFT]: () => json(200, { draft: null }) }),
    );
    await openThread();
    expect(await screen.findByText("No reply is drafted for this conversation.")).toBeTruthy();
    network.routes[THREAD] = () => apiError(404, "resource.not_found");
    renderAppAt(`/inbox?thread=${PRIYA}&filter=all`);
    expect(
      await screen.findByText(/This conversation is not in the mailboxes you can read/),
    ).toBeTruthy();
  });
});
