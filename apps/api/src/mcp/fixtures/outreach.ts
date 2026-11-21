/**
 * T-089's MCP harness on top of `mcp.ts`: a workspace whose roles hold
 * docs/permissions.md's keys (DEMO_ROLE_PERMISSIONS: the owner is an admin,
 * the member a member), the content an agent would send (an offer, the
 * demo's persona, a two-step sequence), and helpers that read a tool's
 * answer and its `app_url`. Fake values only.
 */
import { FIT_THRESHOLD_DEFAULT, RESEARCH_MAX_PAGES } from "@ce/core/constants";
import type { Id } from "@ce/core/ids";
import { DEMO_ROLE_PERMISSIONS, seedWorkspace } from "@ce/testing/seed";
import { expect } from "vitest";
import { database } from "../../features/inbox/fixtures/inbox.ts";
import type { WebhooksApi } from "../../http/routes/webhooks/buildbase/fixtures/webhooks-api.ts";
import { storedWorkspace } from "../../platform/provisioning/index.ts";
import { agentToken, callTool, type RpcAnswer } from "./mcp.ts";

export const APP = "https://app.example.com";

export const OFFER = {
  name: "InvoiceBot",
  oneLiner: "InvoiceBot sends payment reminders and stops them when an invoice is paid.",
  productUrl: "https://invoicebot.example/",
  valueProps: ["Stops reminders the moment a client pays"],
  proofPoints: ["[Your proof point]"],
  pricing: { text: "Pricing is shared on a call.", published: false },
};

export const PERSONA = {
  name: "Agency finance lead",
  offerId: null as string | null,
  titles: { values: ["Head of Finance", "Founder"], why: "Billing sits with them." },
  seniority: { values: ["founder", "head"], why: "Someone who owns billing can say yes." },
  companies: {
    industries: ["Marketing agencies"],
    employeesMin: 20,
    employeesMax: 200,
    locations: ["UK"],
    why: "Monthly retainers mean many small invoices.",
  },
  signals: { values: ["Hiring for accounts receivable"], why: null },
  keywords: { values: ["monthly retainer"], why: null },
  negatives: { values: ["debt recovery"], why: null },
  pains: { values: ["Chasing late invoices by hand"], why: null },
  disqualifiers: { values: ["Fewer than 10 staff"], why: null },
  research: {
    pages: ["Careers page"],
    maxPages: RESEARCH_MAX_PAGES,
    fitThreshold: FIT_THRESHOLD_DEFAULT,
    why: null,
  },
};

export const SEQUENCE = {
  name: "Supplier payments",
  steps: [
    { delayDays: 0, subject: "{{company}} invoices", body: "Hi {{first_name}},\n\nWorth a call?" },
    { delayDays: 3, subject: null, body: "Hi {{first_name}}, a quick nudge on my note below." },
  ],
};

/** A provisioned workspace with the documented roles; tokens for its admin owner and a member. */
export async function outreachTeam(api: WebhooksApi) {
  const tag = crypto.randomUUID();
  const seeded = seedWorkspace(api.fake, {
    name: `Outreach ${tag}`,
    owner: { email: `owner-${tag}@example.com` },
    members: [{ email: `member-${tag}@example.com`, role: "member" }],
    permissions: DEMO_ROLE_PERMISSIONS,
  });
  await api.send("workspace.created", { workspace: seeded.workspace });
  const stored = await storedWorkspace(database(), seeded.workspace._id);
  if (stored === null) throw new Error("not provisioned");
  const [owner, member] = [...seeded.members.values()];
  if (!owner || !member) throw new Error("seed failed");
  const workspaceId: Id<"ws"> = stored.workspaceId;
  return {
    workspaceId,
    buildBaseId: seeded.workspace._id,
    owner,
    member,
    ownerToken: await agentToken(api, owner),
    memberToken: await agentToken(api, member),
  };
}

type Result = NonNullable<RpcAnswer["result"]>;

/** A tool's structured answer, failing the test when the tool refused. */
export async function answered(
  api: WebhooksApi,
  token: string,
  name: string,
  args: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const result = await callTool(api, token, name, args);
  expect(result.isError, `${name}: ${JSON.stringify(result.structuredContent)}`).not.toBe(true);
  return result.structuredContent ?? {};
}

/** A refused tool's error code and details. */
export function refusal(result: Result): { code?: unknown; details?: Record<string, unknown> } {
  expect(result.isError).toBe(true);
  const error = result.structuredContent?.["error"];
  return typeof error === "object" && error !== null ? error : {};
}
