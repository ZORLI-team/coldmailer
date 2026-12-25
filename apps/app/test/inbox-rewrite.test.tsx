// CR-139, CR-186: asking in the composer for a draft to be written again: it
// never approves or saves the draft, and the draft says an agent will do it.
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { API, installNetwork, json } from "./fixtures/fake-api.ts";
import {
  draft,
  DRAFT,
  inboxRoutes,
  installSockets,
  PRIYA,
  THREAD_DRAFT,
} from "./fixtures/inbox.ts";
import { violations } from "./fixtures/home-page.ts";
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
const EDIT = `PUT ${API}/v1/drafts/${DRAFT}/body`;
const REWRITE = `POST ${API}/v1/drafts/${DRAFT}/rewrite`;

function openThread(): Promise<HTMLElement> {
  renderAppAt(`/inbox?thread=${PRIYA}`);
  return screen.findByRole("region", {
    name: "Conversation: Chasing 40+ retainer invoices each month",
  });
}

async function composer(): Promise<HTMLElement> {
  return screen.findByRole("form", { name: "Reply" });
}

describe("asking for a draft to be written again", () => {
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
    expect(within(form).getByText("Waiting for a new version.")).toBeTruthy();
    expect(within(form).getByText(/“Mention the pilot”/)).toBeTruthy();
    expect(within(form).getByRole("link", { name: "See the task" }).getAttribute("href")).toContain(
      taskId,
    );
    expect(within(form).getByRole("button", { name: "Approve and send" })).toBeTruthy();
    expect(await violations()).toEqual([]);
  });
});
