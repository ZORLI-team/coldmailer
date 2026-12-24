/** First emails approved in groups (CR-185), over the campaigns' harness: a campaign with many waiting emails. */
import type { Id } from "@ce/core/ids";
import { and, angles, asc, enrollments, eq, inJsonList, messages, outboxEvents } from "@ce/db";
import { newId } from "@ce/core/ids";
import type { z } from "zod";
import { launchedCampaign } from "../../campaigns/fixtures/campaigns.ts";
import { eventOf, handle } from "../../sequences/fixtures/records.ts";
import { handlerDeps } from "../../sequences/fixtures/sequences.ts";
import { emailGroupWorker } from "../groups/handlers.ts";
import type { groupSchema, groupsSchema } from "../http/group-schemas.ts";
import { companyIn, contactWithAngle, db, researchedIn, send, type As } from "./review.ts";
import type { ContactFacts } from "./rows.ts";

export type Group = z.infer<typeof groupSchema>;
export type Groups = z.infer<typeof groupsSchema>;
export type Campaigning = Awaited<ReturnType<typeof launchedCampaign>>;

export const WRITTEN_WITH = "write_first_email.v1";

/** One more waiting email of the campaign's persona, at a company of its own. */
export async function addEmail(each: Campaigning, facts: ContactFacts = {}): Promise<Id<"ct">> {
  const { workspaceId, persona } = each;
  const companyId = await companyIn(workspaceId, { name: "Northwind" });
  const runId = await researchedIn(workspaceId, companyId, persona.id);
  return await contactWithAngle(workspaceId, companyId, runId, persona.id, {
    writtenWith: WRITTEN_WITH,
    ...facts,
  });
}

/** A running campaign with this many emails that may be approved together. */
export async function campaignWith(emails: number): Promise<Campaigning> {
  const each = await launchedCampaign();
  for (let at = 0; at < emails; at += 1) await addEmail(each);
  return each;
}

export const groupsOf = async (as: As): Promise<Groups> =>
  await (await send("GET", "/v1/email-groups", as)).json<Groups>();

export const startBody = ({ campaign }: Campaigning) => ({
  campaignId: campaign.id,
  writtenWith: WRITTEN_WITH,
});

export async function started(each: Campaigning, over: Record<string, unknown> = {}) {
  const response = await send("POST", "/v1/email-groups", each.as, { ...startBody(each), ...over });
  if (response.status !== 201) throw new Error(`not started: ${await response.text()}`);
  return await response.json<Group>();
}

export const readGroup = async (as: As, id: string): Promise<Group> =>
  await (await send("GET", `/v1/email-groups/${id}`, as)).json<Group>();

export const doTo = (as: As, id: string, action: string, body: unknown = {}) =>
  send("POST", `/v1/email-groups/${id}/${action}`, as, body);

/** Reads one email and approves it, as the Review screen does. */
export async function approve(
  { as, workspaceId, campaign }: Campaigning,
  { contactId, runId }: { contactId: string; runId: string },
  over: Record<string, unknown> = {},
) {
  const [angle] = await db()
    .forWorkspace(workspaceId)
    .select(angles, { where: and(eq(angles.contactId, contactId), eq(angles.runId, runId)) });
  const { writtenAt } = angle ?? {};
  const body = { runId, campaignId: campaign.id, writtenAt, ...over };
  return await send("POST", `/v1/review/${contactId}/approve`, as, body);
}

/** Approves every email of the group's sample. */
export async function readSample(each: Campaigning, group: Group): Promise<void> {
  for (const email of group.sample)
    if (email.state === "waiting") {
      const response = await approve(each, email);
      if (response.status !== 200) throw new Error(`not approved: ${await response.text()}`);
    }
}

/** Runs what the group queued, message after message, to its end; answers how many messages it took. */
export async function work({ workspaceId }: Campaigning, deps = handlerDeps()): Promise<number> {
  const done = new Set<string>();
  for (;;) {
    const rows = await db()
      .forWorkspace(workspaceId)
      .select(outboxEvents, {
        where: eq(outboxEvents.type, "email_group.batch_queued"),
        orderBy: [asc(outboxEvents.createdAt), asc(outboxEvents.id)],
      });
    const next = rows.find(({ id }) => !done.has(id));
    if (next === undefined) return done.size;
    done.add(next.id);
    const payload = next.payload as Record<string, unknown>;
    const { kind } = await handle(
      emailGroupWorker(deps),
      eventOf("email_group.batch_queued", workspaceId, payload),
    );
    if (kind !== "processed") throw new Error(`the group's work ended as ${kind}`);
  }
}

export const enrolledIn = async (workspaceId: Id<"ws">, contactIds: readonly string[]) =>
  await db()
    .forWorkspace(workspaceId)
    .select(enrollments, { where: inJsonList(enrollments.contactId, contactIds) });

/** The message of an enrolment's first email, on its way or sent. */
export async function sentFor(each: Campaigning, enrollmentId: string): Promise<void> {
  await db()
    .forWorkspace(each.workspaceId)
    .insert(messages, {
      id: newId("msg"),
      mailboxId: each.mailboxId,
      direction: "outbound",
      purpose: "cold",
      status: "sent",
      idempotencyKey: `${enrollmentId}:1`,
      attempts: 1,
      rfcMessageId: `<${enrollmentId}@trybrightside.example>`,
      references: [],
      subject: "Hello",
      fromAddress: "sam@trybrightside.example",
      addresses: { to: [], cc: [] },
    });
}
