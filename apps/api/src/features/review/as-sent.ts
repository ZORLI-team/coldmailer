/**
 * The first email as the campaign sends it (CR-186). An angle's texts are
 * written for the built-in first email, and a campaign's sequence may word
 * its own around them, so what a person approves is worded by the campaign
 * that will send it: its first step, its subject lines and the tags of the
 * first mailbox it sends from.
 */
import type { Id } from "@ce/core/ids";
import { renderTemplate, type SlotValues } from "@ce/core/templates";
import type { Database } from "@ce/db";
import type { AngleRow } from "../angles/index.ts";
import { campaignForPersona, type CampaignRow } from "../campaigns/index.ts";
import { campaignsOfPersona, poolOf } from "../campaigns/store.ts";
import { namedWhenEmpty, type ShownValues } from "../merge-tags/named.ts";
import { mergeTagValues, overlaid } from "../merge-tags/values.ts";
import { findSequence, stepsOf } from "../sequences/store.ts";

export interface Wording {
  readonly campaign: Pick<CampaignRow, "id" | "name">;
  /** The subject lines it may use: the campaign's own, else its sequence's. */
  readonly subjects: readonly string[];
  readonly body: string;
  /** The company's and the mailbox's merge tags. */
  readonly tags: SlotValues;
}

interface For {
  /** The campaign to show it for, or the one an approval would pick. */
  readonly campaignId?: string | undefined;
  /** The sequence it was approved for; that one is shown from then on. */
  readonly sequenceId: string | null;
}

async function campaignFor(
  db: Database,
  workspaceId: Id<"ws">,
  personaId: string,
  { campaignId, sequenceId }: For,
): Promise<CampaignRow | null> {
  if (campaignId !== undefined)
    return await campaignForPersona(db, workspaceId, personaId, campaignId);
  const targeting = await campaignsOfPersona(db, workspaceId, personaId);
  if (sequenceId !== null) return targeting.find((each) => each.sequenceId === sequenceId) ?? null;
  return targeting.some((each) => each.status !== "archived")
    ? await campaignForPersona(db, workspaceId, personaId)
    : null;
}

/** How the campaign words this first email, or null when no campaign would send it. */
export async function wordingFor(
  db: Database,
  workspaceId: Id<"ws">,
  angle: Pick<AngleRow, "personaId">,
  wanted: For,
): Promise<Wording | null> {
  const campaign = await campaignFor(db, workspaceId, angle.personaId, wanted);
  if (campaign === null) return null;
  const sequence = await findSequence(db, workspaceId, campaign.sequenceId);
  if (sequence === null) return null;
  const [first] = await stepsOf(db, workspaceId, sequence.id, sequence.version);
  if (first === undefined) return null;
  const subjects = campaign.subjects.length > 0 ? campaign.subjects : [first.subject ?? ""];
  const [mailbox] = await poolOf(db, workspaceId, campaign.id);
  const tags =
    mailbox === undefined
      ? {}
      : await mergeTagValues(db.forWorkspace(workspaceId), mailbox.mailboxId as Id<"mbx">, [
          ...subjects,
          first.body,
        ]);
  return { campaign: { id: campaign.id, name: campaign.name }, subjects, body: first.body, tags };
}

/** The email in the campaign's words; a slot nobody filled shows its name, and approval refuses it. */
export function worded({ subjects, body, tags }: Wording, values: ShownValues) {
  const shown = namedWhenEmpty([...subjects, body], {
    data: overlaid(values.data, tags),
    ai: values.ai,
  });
  const [first, ...others] = subjects.map((subject) => renderTemplate({ subject, body }, shown));
  return {
    subject: first?.subject ?? "",
    body: first?.text ?? "",
    otherSubjects: others.map(({ subject }) => subject),
  };
}
