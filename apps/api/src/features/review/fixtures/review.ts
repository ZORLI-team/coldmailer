/**
 * The review queue's Workers test harness, on the mailboxes harness (its
 * guards and caller, which record the permissions checked and refuse on
 * request, its fake clock and provisioned workspaces): a persona as its
 * editor saves it, a researched company with its brief, evidence and fit,
 * a contact with a checked address and the angle research wrote for them,
 * a mailbox of the member's and a sequence whose first email uses the
 * angle's slots, and recording stand-ins for the sequence and research
 * Workflows. Rows are written as their features write them; no model,
 * Workflow, mail host or DNS is reached. Fake values only.
 */
import { newId, type Id } from "@ce/core/ids";
import { asc, mailboxes, outboxEvents } from "@ce/db";
import { afterAll, beforeAll } from "vitest";
import type { ResearchRunParams, ResearchRuns } from "../../../workflows/research/index.ts";
import { claimResource } from "../../../platform/ownership/index.ts";
import { DEFAULT_FIRST_EMAIL } from "../../angles/index.ts";
import { CONTENT } from "../../personas/fixtures/personas.ts";
import { recordingRuns } from "../../sequences/fixtures/sequences.ts";
import { setSequenceRunsFactory } from "../../sequences/http/index.ts";
import { setReviewResearchRuns } from "../http/index.ts";
import {
  companyIn,
  contactWithAngle,
  researchedIn,
  type ContactFacts,
  type Scored,
} from "./rows.ts";
import {
  clock,
  db,
  member,
  provisionedWorkspace,
  send,
  type As,
} from "../../mailboxes/fixtures/mailboxes-api.ts";
import { complianceFooterFor } from "../../sequences/fixtures/footer.ts";

export {
  clock,
  db,
  member,
  provisionedWorkspace,
  send,
  useMailboxesApi as useReview,
  type As,
} from "../../mailboxes/fixtures/mailboxes-api.ts";
export { CONTENT };
export {
  companyIn,
  contactWithAngle,
  researchedIn,
  SLOTS,
  type CompanyFacts,
  type ContactFacts,
  type Scored,
} from "./rows.ts";

export const sequenceRuns = recordingRuns();
export const researchStarts: ResearchRunParams[] = [];

const researchRuns: ResearchRuns = {
  start(params) {
    researchStarts.push(params);
    return Promise.resolve();
  },
  stop: () => Promise.resolve(),
  isRunning: () => Promise.resolve(true),
};

/** Installs the recording Workflows for the file's tests. */
export function useRecordedWorkflows(): void {
  let sequences: ReturnType<typeof setSequenceRunsFactory> | null = null;
  let research: ReturnType<typeof setReviewResearchRuns> | null = null;
  beforeAll(() => {
    sequences = setSequenceRunsFactory(() => Promise.resolve(sequenceRuns));
    research = setReviewResearchRuns(() => Promise.resolve(researchRuns));
  });
  afterAll(() => {
    if (sequences !== null) setSequenceRunsFactory(sequences);
    if (research !== null) setReviewResearchRuns(research);
  });
}

/** A persona of `as`'s, saved as the editor saves it; `content` replaces parts of the demo's. */
export async function personaOf(as: As, content: Partial<typeof CONTENT> = {}, shared = true) {
  const response = await send("POST", "/v1/personas", as, {
    ...CONTENT,
    ...content,
    ...(shared ? { scope: "shared" } : {}),
  });
  if (response.status !== 201) throw new Error(`persona not saved: ${String(response.status)}`);
  return await response.json<{ id: Id<"prs">; version: number }>();
}

/** A shared mailbox `as` connected, which their enrolments may send from. */
export async function mailboxFor(
  as: As,
  scope: "shared" | "personal" = "shared",
): Promise<Id<"mbx">> {
  const id = newId("mbx");
  const data = db();
  await data.batch([
    data.forWorkspace(as.workspaceId).insert(mailboxes, {
      id,
      address: `sam-${id.slice(-6).toLowerCase()}@trybrightside.example`,
      displayName: "Sam",
      provider: "smtp",
      providerAppId: null,
      providerAppScope: null,
      connectedBy: as.userId,
      connectedAt: clock.now(),
    }),
    claimResource(data, as.workspaceId, {
      resourceType: "mailbox",
      resourceId: id,
      ownerId: as.userId,
      scope,
    }),
  ]);
  return id;
}

/** A sequence whose emails use the angle's slots (`slots` replaces the first email's body). */
export async function sequenceFor(
  as: As,
  body = DEFAULT_FIRST_EMAIL.body,
  later: readonly string[] = ["Hi {{first_name}}, did this reach the right person?"],
): Promise<Id<"seq">> {
  await complianceFooterFor(as.workspaceId);
  const response = await send("POST", "/v1/sequences", as, {
    name: "Researched first email",
    steps: [
      { delayDays: 0, subject: DEFAULT_FIRST_EMAIL.subject, body },
      ...later.map((text) => ({ delayDays: 3, subject: null, body: text })),
    ],
  });
  if (response.status !== 201) throw new Error(`sequence not saved: ${String(response.status)}`);
  return (await response.json<{ id: Id<"seq"> }>()).id;
}

/** Everything one approval needs: a member, their persona, mailbox and sequence, a waiting angle. */
export async function waitingAngle(facts: ContactFacts = {}, scored: Scored = {}) {
  const { workspaceId } = await provisionedWorkspace();
  const as = member(workspaceId);
  const persona = await personaOf(as);
  const companyId = await companyIn(workspaceId);
  const runId = await researchedIn(workspaceId, companyId, persona.id, scored);
  const contactId = await contactWithAngle(workspaceId, companyId, runId, persona.id, facts);
  return { workspaceId, as, persona, companyId, runId, contactId };
}

/** The events with this type in the workspace's outbox, oldest first. */
export async function eventsOf(workspaceId: Id<"ws">, type: string) {
  const rows = await db()
    .forWorkspace(workspaceId)
    .select(outboxEvents, { orderBy: [asc(outboxEvents.occurredAt), asc(outboxEvents.id)] });
  return rows
    .filter((row) => row.type === type)
    .map((row) => ({
      payload: row.payload as Record<string, unknown>,
      actor: row.actor,
      subject: row.subject,
    }));
}
