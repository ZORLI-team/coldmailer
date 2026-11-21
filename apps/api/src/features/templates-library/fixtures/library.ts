/**
 * The template library's Workers test harness: T-015's webhooks harness
 * (first-run setup against the fake BuildBase through the global fetch, the
 * real guards, workspaces provisioned by signed webhooks), teams whose keys
 * BuildBase decides, the library's Collections in the fake, and the shared
 * cache emptied after each test. The templates are the demo's own example
 * (an agency's finance lead, a short invoice-reminder sequence). Fake
 * values only; nothing leaves for a real host.
 */
import { FIT_THRESHOLD_DEFAULT, RESEARCH_MAX_PAGES } from "@ce/core/constants";
import type { FakeUser } from "@ce/testing/buildbase";
import { seedWorkspace } from "@ce/testing/seed";
import { env } from "cloudflare:workers";
import { afterEach, expect } from "vitest";
import { createEventRuntime } from "../../../events/runtime.ts";
import {
  useWebhooksApi,
  type WebhooksApi,
} from "../../../http/routes/webhooks/buildbase/fixtures/webhooks-api.ts";
import { COLLECTIONS_CACHE_PREFIX } from "../../../platform/buildbase/index.ts";
import { storedWorkspace } from "../../../platform/provisioning/index.ts";
import { TEMPLATE_COLLECTIONS } from "../model.ts";

/** Empties the cached Collections. */
export async function clearCollectionsCache(): Promise<void> {
  const listed = await env.CACHE.list({ prefix: COLLECTIONS_CACHE_PREFIX });
  await Promise.all(listed.keys.map((key) => env.CACHE.delete(key.name)));
}

export function useTemplateLibrary(): WebhooksApi {
  const api = useWebhooksApi();
  afterEach(async () => {
    await clearCollectionsCache();
    api.fake.state.collections.clear();
    api.fake.state.requests.splice(0);
  });
  return api;
}

export const PERSONA_TEMPLATE = {
  name: "Agency finance lead",
  description: "Finance and operations leads at agencies that bill monthly retainers.",
  industry: "Marketing agencies",
  content: {
    titles: {
      values: ["Head of Finance", "Finance Manager", "Founder"],
      why: "In agencies this size, billing sits with finance or the founder.",
    },
    seniority: { values: ["founder", "head", "manager"], why: "Someone who owns billing." },
    companies: {
      industries: ["Marketing agencies", "Design studios"],
      employeesMin: 20,
      employeesMax: 200,
      locations: ["US", "UK"],
      why: "Monthly retainers mean many small invoices.",
    },
    signals: { values: ["Hiring for accounts receivable"], why: "Reminders are manual today." },
    pains: { values: ["Chasing late invoices by hand"] },
    research: { pages: ["Careers page", "Services page"], why: "Job ads show a billing hire." },
  },
};

export const SEQUENCE_TEMPLATE = {
  name: "Invoice reminders, three touches",
  description: "A first email and two short follow-ups a week apart.",
  industry: "Marketing agencies",
  content: JSON.stringify({
    steps: [
      {
        delayDays: 0,
        subject: "Late invoices at {{company}}",
        body: "Hi {{first_name}},\n\n{{ai:opener}}\n\nWorth a look?",
      },
      { delayDays: 3, body: "Hi {{first_name}}, a short nudge on my note above." },
      { delayDays: 7, subject: null, body: "Last one from me, {{first_name}}." },
    ],
  }),
};

/** What a persona template copies as, with the parts it left out filled in. */
export const COPIED_PERSONA = {
  titles: PERSONA_TEMPLATE.content.titles,
  seniority: PERSONA_TEMPLATE.content.seniority,
  companies: PERSONA_TEMPLATE.content.companies,
  signals: PERSONA_TEMPLATE.content.signals,
  keywords: { values: [], why: null },
  negatives: { values: [], why: null },
  pains: { values: ["Chasing late invoices by hand"], why: null },
  disqualifiers: { values: [], why: null },
  research: {
    pages: ["Careers page", "Services page"],
    maxPages: RESEARCH_MAX_PAGES,
    fitThreshold: FIT_THRESHOLD_DEFAULT,
    why: "Job ads show a billing hire.",
  },
};

/** Puts the templates in the fake BuildBase's Collections; answers their record ids. */
export function stockLibrary(
  api: WebhooksApi,
  records: {
    personas?: Record<string, unknown>[];
    sequences?: Record<string, unknown>[];
  } = {},
): { personas: string[]; sequences: string[] } {
  const personas = api.fake.setCollection(
    TEMPLATE_COLLECTIONS.persona,
    records.personas ?? [PERSONA_TEMPLATE],
  );
  const sequences = api.fake.setCollection(
    TEMPLATE_COLLECTIONS.sequence,
    records.sequences ?? [SEQUENCE_TEMPLATE],
  );
  return {
    personas: personas.map((record) => record.recordId),
    sequences: sequences.map((record) => record.recordId),
  };
}

const KEYS = {
  admin: ["resources.read", "offers.update", "campaigns.launch"],
  editor: ["resources.read", "offers.update", "campaigns.launch"],
  viewer: ["resources.read"],
};

/** A workspace provisioned by webhook: its owner, two members and a reviewer, each signed in on demand. */
export async function team(api: WebhooksApi) {
  const tag = crypto.randomUUID();
  const seeded = seedWorkspace(api.fake, {
    name: `Team ${tag}`,
    owner: { email: `owner-${tag}@example.com` },
    members: [
      { email: `member-${tag}@example.com`, role: "editor" },
      { email: `colleague-${tag}@example.com`, role: "editor" },
      { email: `reviewer-${tag}@example.com`, role: "viewer" },
    ],
    permissions: KEYS,
  });
  await api.send("workspace.created", { workspace: seeded.workspace });
  const stored = await storedWorkspace(createEventRuntime(env).db, seeded.workspace._id);
  if (stored === null) throw new Error("not provisioned");
  const [owner, member, colleague, reviewer] = [...seeded.members.values()];
  if (!owner || !member || !colleague || !reviewer) throw new Error("seed failed");
  const sessions = new Map<string, string>();
  const as = async (user: FakeUser, path: string, init: RequestInit = {}) => {
    const session = sessions.get(user._id) ?? (await api.signIn(user)).sessionId;
    sessions.set(user._id, session);
    return api.call(path, session, {
      ...init,
      workspace: seeded.workspace._id,
      headers: { "Content-Type": "application/json" },
    });
  };
  const post = (user: FakeUser, path: string, body: unknown) =>
    as(user, path, { method: "POST", body: JSON.stringify(body) });
  return { workspaceId: stored.workspaceId, owner, member, colleague, reviewer, as, post };
}

export type Team = Awaited<ReturnType<typeof team>>;

/** Reads a JSON answer after checking its status. */
export async function answered<T>(response: Response, status: number): Promise<T> {
  expect(response.status, await response.clone().text()).toBe(status);
  return await response.json<T>();
}

/** The error a refused request answered with, after checking its status. */
export async function refusal(response: Response, status: number) {
  const body = await answered<{ error: { code: string; details: Record<string, unknown> } }>(
    response,
    status,
  );
  return body.error;
}
