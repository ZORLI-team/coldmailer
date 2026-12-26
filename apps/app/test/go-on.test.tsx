// CR-237: after a decision the next one opens, or the person closes, in
// Review, the inbox and Tasks.
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { after } from "../src/lib/after.ts";
import { API, installNetwork, json } from "./fixtures/fake-api.ts";
import {
  approval,
  DANIEL as DANIEL_THREAD_ID,
  DANIEL_THREAD,
  draft,
  DRAFT,
  inboxRoutes,
  LIST,
  PRIYA,
  thread,
  threadView,
} from "./fixtures/inbox.ts";
import { currentPath, renderAppAt } from "./fixtures/render-app.tsx";
import {
  APPROVE,
  DANIEL,
  QUEUE,
  queueItem,
  REJECT,
  reviewItem,
  reviewRoutes,
  RHEA,
  RUN,
} from "./fixtures/review.ts";
import { resetSdk } from "./fixtures/sdk.ts";
import { ASKING, asking, DECIDE, detail, REVIEW, task, taskRoutes } from "./fixtures/tasks.ts";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);

for (const name of ["setPointerCapture", "releasePointerCapture", "hasPointerCapture"] as const)
  if (!(name in Element.prototype))
    Object.defineProperty(Element.prototype, name, { value: () => false });
if (!("scrollIntoView" in Element.prototype))
  Object.defineProperty(Element.prototype, "scrollIntoView", { value: () => undefined });

beforeEach(() => {
  resetSdk();
});

const press = async (name: string) => {
  await userEvent.click(await screen.findByRole("button", { name }));
};

describe("what comes after the open item", () => {
  const is = (wanted: string) => (item: string) => item === wanted;

  it("CR-237 is the one below it, from the last the first, and none when it was alone", () => {
    expect(after(["a", "b", "c"], is("b"))).toBe("c");
    expect(after(["a", "b", "c"], is("c"))).toBe("a");
    expect(after(["a"], is("a"))).toBeUndefined();
  });

  it("CR-237 is the first when the open one has left the list, and skips what does not wait", () => {
    expect(after(["a", "b"], is("gone"))).toBe("a");
    expect(after(["a", "b", "c"], is("a"), is("c"))).toBe("c");
  });
});

describe("after deciding about a first email", () => {
  const decision = (decided: "approved" | "rejected") => () =>
    json(200, {
      decision: decided,
      reason: decided === "rejected" ? "not_a_fit" : null,
      edited: false,
      sequenceId: null,
      enrollmentId: null,
      reviewedBy: "u1",
      reviewedAt: 1,
    });
  const routes = () =>
    reviewRoutes({
      [`GET ${API}/v1/review/${RHEA}?runId=${RUN}`]: () =>
        json(
          200,
          reviewItem({
            contactId: RHEA,
            company: { name: "Blue Kettle Marketing", domain: "bluekettle.example", brief: null },
          }),
        ),
      [APPROVE]: decision("approved"),
      [REJECT]: decision("rejected"),
    });

  const approve = async (how: string) => {
    renderAppAt(`/review?contact=${DANIEL}&run=${RUN}`);
    await press("Approve and enrol");
    const dialog = within(await screen.findByRole("dialog"));
    await dialog.findByRole("radio", { name: "Agency finance leads" });
    await userEvent.click(dialog.getByRole("button", { name: how }));
    await screen.findByText("Enrolled Daniel Okafor");
  };

  it("CR-237 Approve and open next shows the next email", async () => {
    installNetwork(routes());
    await approve("Approve and open next");
    await screen.findByRole("heading", { level: 2, name: "Blue Kettle Marketing" });
    expect(currentPath()).toContain(`contact=${RHEA}`);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("CR-237 Approve and close leaves the list with nothing open", async () => {
    installNetwork(routes());
    await approve("Approve and close");
    await screen.findByText("Nothing open");
    expect(currentPath()).toBe("/review?closed=true");
  });

  it("CR-237 with no other email there is one way to approve", async () => {
    installNetwork({
      ...routes(),
      [QUEUE]: () => json(200, { items: [queueItem()], next: null, nextCursor: null }),
    });
    await approve("Approve and enrol");
    expect(screen.queryByRole("button", { name: "Approve and close" })).toBeNull();
  });

  it("CR-237 rejecting opens the next email too, and Undo stays", async () => {
    installNetwork(routes());
    renderAppAt(`/review?contact=${DANIEL}&run=${RUN}`);
    await press("Reject");
    await userEvent.click(await screen.findByRole("menuitem", { name: "Not a fit" }));
    await screen.findByRole("heading", { level: 2, name: "Blue Kettle Marketing" });
    expect(screen.getByRole("button", { name: "Undo" })).toBeTruthy();
  });
});

describe("after deciding about a reply", () => {
  const routes = () => {
    const items = [
      thread({ reply: "needs_approval" }),
      { ...DANIEL_THREAD, reply: "needs_approval" },
    ];
    return inboxRoutes({
      [LIST]: () => json(200, { items, next: null, nextCursor: null }),
      [`POST ${API}/v1/drafts/${DRAFT}/approve`]: () =>
        json(200, { draft: draft({ status: "approved", approval: approval() }) }),
      [`PUT ${API}/v1/drafts/${DRAFT}/body`]: () =>
        json(200, { draft: draft({ version: 2, body: "Yes." }) }),
      [`GET ${API}/v1/threads/${DANIEL_THREAD_ID}`]: () =>
        json(200, threadView({ thread: DANIEL_THREAD })),
      [`GET ${API}/v1/drafts?threadId=${DANIEL_THREAD_ID}`]: () => json(200, { draft: null }),
    });
  };

  it("CR-237 Approve and open next opens the next thread, with Undo in the toast", async () => {
    installNetwork(routes());
    renderAppAt(`/inbox?thread=${PRIYA}`);
    await press("Approve and open next");
    await waitFor(() => {
      expect(currentPath()).toContain(DANIEL_THREAD_ID);
    });
    expect((await screen.findAllByRole("button", { name: "Undo" })).length).toBeGreaterThan(0);
  });

  it("CR-237 an edited reply is approved and moved on from as well", async () => {
    const network = installNetwork(routes());
    renderAppAt(`/inbox?thread=${PRIYA}`);
    await userEvent.type(await screen.findByLabelText("Reply text"), " Thanks.");
    await press("Approve and open next");
    await waitFor(() => {
      expect(currentPath()).toContain(DANIEL_THREAD_ID);
    });
    expect(network.sent(`POST ${API}/v1/drafts/${DRAFT}/approve`)[0]?.body).toEqual({ version: 2 });
  });

  it("CR-237 Approve and close goes back to the list", async () => {
    installNetwork(routes());
    renderAppAt(`/inbox?thread=${PRIYA}`);
    await press("Approve and close");
    await screen.findByText("Pick a conversation");
    expect(currentPath()).not.toContain("thread=");
  });
});

describe("after deciding about a task", () => {
  it("CR-237 Approve and open next opens the next one that needs a person", async () => {
    installNetwork(
      taskRoutes({
        [DECIDE]: () => json(200, task()),
        [`GET ${API}/v1/tasks/${ASKING}`]: () =>
          json(200, detail({ ...asking, answers: {}, history: [] })),
      }),
    );
    renderAppAt(`/tasks?task=${REVIEW}`);
    await press("Approve and open next");
    await screen.findByRole("dialog", { name: asking.title });
    expect(currentPath()).toContain(ASKING);
  });
});
