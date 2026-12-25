/**
 * F-030's end-to-end check of approval (T-036), before the composer exists
 * (T-037 adds the screen and its Playwright flow): against the real API
 * Worker and the fake BuildBase with the demo seeded, the signed-in founder
 * finds a demo draft waiting for approval, approves it (the undo window
 * opens on the mailbox's coordinator) and undoes it, through the browser
 * context's session. Nothing is sent: the undo comes inside the window.
 */
import { UNDO_WINDOW_SECONDS } from "@ce/core/constants";
import { MS_PER_SECOND } from "@ce/core/time";
import {
  chromium,
  type APIResponse,
  type Browser,
  type BrowserContext,
  type Page,
} from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { seedDemoDatabase } from "./demo-seed.ts";
import { finishSetup as walkSetup } from "./setup-flow.ts";
import { startStack, type Stack } from "./stack.ts";

const WEBHOOK_SECRET = "whsec-approval-e2e";

let stack: Stack;
let browser: Browser;
let founder: BrowserContext;

interface Draft {
  id: string;
  status: string;
  version: number;
  canApprove: boolean;
  approval: { state: string; approvedAt: number; sendAt: number } | null;
}

/** Setup with the code from the logs, BuildBase's details, sign-in, and the webhook secret. */
async function finishSetup(page: Page): Promise<void> {
  await walkSetup(stack, page, WEBHOOK_SECRET);
}

function founderWorkspace(): string {
  const workspace = [...stack.buildbase.state.workspaces.values()].find(
    (each) => each.name === "Founder workspace",
  );
  if (workspace === undefined) throw new Error("the demo has no founder workspace");
  return workspace._id;
}

/** A call to the API as the signed-in founder, in the founder workspace. */
async function api(path: string, body?: unknown): Promise<APIResponse> {
  const headers = { "X-Workspace-Id": founderWorkspace(), Origin: stack.appOrigin };
  const url = `${stack.apiOrigin}${path}`;
  return body === undefined
    ? await founder.request.get(url, { headers })
    : await founder.request.post(url, { headers, data: body });
}

async function waitingDraft(): Promise<Draft> {
  const threads = (await (await api("/v1/threads")).json()) as { items: { id: string }[] };
  for (const thread of threads.items) {
    const answer = (await (await api(`/v1/drafts?threadId=${thread.id}`)).json()) as {
      draft: Draft | null;
    };
    if (answer.draft?.status === "needs_approval" && answer.draft.canApprove) return answer.draft;
  }
  throw new Error("no demo draft waits for approval");
}

beforeAll(async () => {
  stack = await startStack();
  browser = await chromium.launch();
  founder = await browser.newContext();
  const page = await founder.newPage();
  await finishSetup(page);
  await page.close();
  seedDemoDatabase(stack);
});

afterAll(async () => {
  await browser.close();
  await stack.close();
});

describe("approving a reply draft", () => {
  it("AC-F030-2 approval opens an UNDO_WINDOW_SECONDS window and undo returns the draft to Needs approval", async () => {
    const draft = await waitingDraft();
    const approved = await api(`/v1/drafts/${draft.id}/approve`, { version: draft.version });
    expect(approved.status()).toBe(200);
    const { draft: locked } = (await approved.json()) as { draft: Draft };
    expect(locked.status).toBe("approved");
    expect(locked.approval?.state).toBe("pending");
    expect((locked.approval?.sendAt ?? 0) - (locked.approval?.approvedAt ?? 0)).toBe(
      UNDO_WINDOW_SECONDS * MS_PER_SECOND,
    );

    const undone = await api(`/v1/drafts/${draft.id}/undo`, {});
    expect(undone.status()).toBe(200);
    const { draft: back } = (await undone.json()) as { draft: Draft };
    expect(back.status).toBe("needs_approval");
    expect(back.approval?.state).toBe("undone");
    expect((await api(`/v1/drafts/${draft.id}/undo`, {})).status()).toBe(409);
  });
});
