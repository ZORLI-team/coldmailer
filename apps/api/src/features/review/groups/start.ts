/**
 * Starting a group of first emails (CR-185): up to EMAIL_GROUP_MAX of one
 * campaign, written with the same version of the instructions, in an order
 * the product picks at random, so nobody chooses which are read.
 */
import { EMAIL_GROUP_MAX, EMAIL_GROUP_SAMPLE } from "@ce/core/constants";
import { AppError, CORE_ERRORS, isAppError } from "@ce/core/errors";
import {
  and,
  angles,
  asc,
  countAll,
  emailGroupItems,
  emailGroups,
  eq,
  isNotNull,
  type Database,
} from "@ce/db";
import { commitAndDispatch } from "../../../events/publish.ts";
import { CAMPAIGN_ERRORS, campaignForPersona, type CampaignRow } from "../../campaigns/index.ts";
import { campaignEnded } from "../../sequences/campaign-end.ts";
import { findCampaign } from "../../campaigns/store.ts";
import type { PersonaViewer } from "../../personas/visible.ts";
import { visiblePersonaIds } from "../queue.ts";
import type { DecisionContext } from "../reject.ts";
import { EMAIL_GROUP_ERRORS } from "./errors.ts";
import { groupChanged } from "./events.ts";
import { finishIfDecided } from "./finish.ts";
import { approvableTogether, sellsFor, type GroupRow } from "./store.ts";

/** A group with one email in it is just that email. */
const SMALLEST = 2;

export interface PossibleGroup {
  readonly campaign: CampaignRow;
  readonly writtenWith: string;
  readonly emails: number;
}

/** The campaign that would take this persona's emails, or null; none takes them after its last day. */
export async function takes(
  db: Database,
  member: PersonaViewer,
  personaId: string,
  now: number,
): Promise<CampaignRow | null> {
  const campaign = await campaignForPersona(db, member.workspaceId, personaId, now).catch(
    (error: unknown) => {
      if (isAppError(error) && error.code === CAMPAIGN_ERRORS.noCampaign.code) return null;
      throw error;
    },
  );
  return campaignEnded(campaign, now) ? null : campaign;
}

/** The groups that could be started now, for the personas the member may see. */
export async function possibleGroups(
  db: Database,
  member: PersonaViewer,
  now: number,
): Promise<PossibleGroup[]> {
  const workspace = db.forWorkspace(member.workspaceId);
  const waiting = await workspace.aggregate(
    angles,
    { personaId: angles.personaId, emails: countAll },
    { where: approvableTogether(workspace), groupBy: [angles.personaId] },
  );
  const personaIds = waiting.flatMap(({ personaId, emails }) =>
    emails < SMALLEST ? [] : [personaId],
  );
  const visible = await visiblePersonaIds(db, member, personaIds);
  const found = await Promise.all(
    [...visible].map(async (personaId) => {
      const campaign = await takes(db, member, personaId, now);
      if (campaign === null) return [];
      const versions = await workspace.aggregate(
        angles,
        { writtenWith: angles.promptVersion, emails: countAll },
        {
          where: and(approvableTogether(workspace), sellsFor(campaign)),
          groupBy: [angles.promptVersion],
        },
      );
      return versions.flatMap(({ writtenWith, emails }) =>
        writtenWith === null || emails < SMALLEST ? [] : [{ campaign, writtenWith, emails }],
      );
    }),
  );
  return found.flat();
}

/** The same emails in an order nobody can foresee. */
function shuffled<Item>(items: readonly Item[]): Item[] {
  return items
    .map((item) => ({ item, at: crypto.getRandomValues(new Uint32Array(1))[0] ?? 0 }))
    .toSorted((one, other) => one.at - other.at)
    .map(({ item }) => item);
}

export interface GroupStart {
  readonly campaignId: string;
  readonly writtenWith: string;
  /** How many to read; at least EMAIL_GROUP_SAMPLE, or the whole group. */
  readonly sampleSize?: number | undefined;
}

/** Starts the group, or answers the one of the same campaign and version that is being read. */
export async function startGroup(
  context: DecisionContext,
  member: PersonaViewer,
  input: GroupStart,
): Promise<GroupRow> {
  const { runtime, logger } = context;
  const { db } = runtime;
  const { workspaceId, userId } = member;
  const workspace = db.forWorkspace(workspaceId);
  const campaign = await findCampaign(db, workspaceId, input.campaignId);
  if (
    campaign === null ||
    !(await visiblePersonaIds(db, member, [campaign.personaId])).has(campaign.personaId)
  )
    throw new AppError(CAMPAIGN_ERRORS.notFound);
  if (campaign.status === "archived") throw new AppError(CAMPAIGN_ERRORS.archived);
  if (campaignEnded(campaign, runtime.now())) throw new AppError(CAMPAIGN_ERRORS.ended);
  const beingRead = async () => {
    const [row] = await workspace.select(emailGroups, {
      where: and(
        eq(emailGroups.campaignId, campaign.id),
        eq(emailGroups.writtenWith, input.writtenWith),
        eq(emailGroups.status, "reading"),
      ),
      limit: 1,
    });
    return row ?? null;
  };
  const open = await beingRead();
  if (open !== null && !(await finishIfDecided(context, member, open))) return open;
  const emails = await workspace.select(angles, {
    where: and(
      approvableTogether(workspace),
      sellsFor(campaign),
      isNotNull(angles.promptVersion),
      eq(angles.promptVersion, input.writtenWith),
    ),
    orderBy: [asc(angles.writtenAt), asc(angles.contactId)],
    limit: EMAIL_GROUP_MAX,
  });
  if (emails.length < SMALLEST) throw new AppError(EMAIL_GROUP_ERRORS.tooFew);
  const now = runtime.now();
  const fields = {
    id: runtime.newId("egr"),
    campaignId: campaign.id,
    personaId: campaign.personaId,
    writtenWith: input.writtenWith,
    status: "reading" as const,
    sampleSize: Math.max(input.sampleSize ?? EMAIL_GROUP_SAMPLE, EMAIL_GROUP_SAMPLE),
    stopReason: null,
    note: null,
    startedBy: userId,
    decidedBy: null,
    decidedAt: null,
  };
  const uow = workspace.unitOfWork().add(workspace.insert(emailGroups, fields));
  const items = shuffled(emails).map(({ contactId, runId, writtenAt }, position) => ({
    groupId: fields.id,
    contactId,
    runId,
    position,
    writtenAt,
    leftReason: null,
  }));
  for (const query of workspace.insertMany(emailGroupItems, items)) uow.add(query);
  const events = { ...runtime, actor: userId, correlationId: context.correlationId };
  try {
    await commitAndDispatch(
      runtime,
      uow,
      [groupChanged(events, workspaceId, fields, "reading")],
      logger,
    );
  } catch (error) {
    // Two people started it at the same moment: both read the same one.
    const other =
      isAppError(error) && error.code === CORE_ERRORS.conflict.code ? await beingRead() : null;
    if (other === null) throw error;
    return other;
  }
  logger.info("email group started", { groupId: fields.id, emails: items.length });
  return { ...fields, workspaceId, createdAt: now, updatedAt: now };
}
