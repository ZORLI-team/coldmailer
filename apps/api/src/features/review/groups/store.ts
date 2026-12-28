/** The rows of first emails approved in groups (CR-185): which emails may go in one, and a group's own. */
import {
  and,
  angles,
  contactEmails,
  contacts,
  emailGroupItems,
  emailGroups,
  eq,
  fitScores,
  inArray,
  inJsonList,
  isNotNull,
  isNull,
  not,
  type Row,
  type ScopedQuery,
  type ScopedRepository,
  type SelectOptions,
} from "@ce/db";
import type { CampaignRow } from "../../campaigns/store.ts";
import { unreviewed } from "../store.ts";

export type GroupRow = Row<typeof emailGroups>;
export type GroupItemRow = Row<typeof emailGroupItems>;
export type GroupStatus = GroupRow["status"];
type Condition = NonNullable<SelectOptions["where"]>;

/**
 * The first emails (`angles` rows) that wait for a decision and may be
 * approved without being read: they passed every check, nobody changed
 * them since, their company still fits, and their person can be written to, at an address
 * that is not only an agent's word (CR-250).
 */
export function approvableTogether(workspace: ScopedRepository): Condition | undefined {
  return and(
    eq(angles.status, "ready"),
    isNull(angles.editedAt),
    isNotNull(angles.promptVersion),
    unreviewed(workspace),
    workspace.exists(
      fitScores,
      and(
        eq(fitScores.companyId, angles.companyId),
        eq(fitScores.personaId, angles.personaId),
        eq(fitScores.runId, angles.runId),
        eq(fitScores.status, "accepted"),
      ),
    ),
    workspace.exists(
      contacts,
      and(
        eq(contacts.id, angles.contactId),
        isNotNull(contacts.email),
        isNotNull(contacts.timeZone),
        not(
          workspace.exists(
            contactEmails,
            and(eq(contactEmails.address, contacts.email), eq(contactEmails.source, "agent")),
          ),
        ),
      ),
    ),
  );
}

/** Emails that sell what the campaign does. */
export const sellsFor = (campaign: CampaignRow): Condition | undefined =>
  and(
    eq(angles.personaId, campaign.personaId),
    campaign.offerId === null ? undefined : eq(angles.offerId, campaign.offerId),
  );

export async function groupById(workspace: ScopedRepository, id: string): Promise<GroupRow | null> {
  const [row] = await workspace.select(emailGroups, { where: eq(emailGroups.id, id), limit: 1 });
  return row ?? null;
}

/** Stops the groups being read or approved that this email is in: one of their emails was rejected. */
export function stopGroupsQuery(
  workspace: ScopedRepository,
  email: { readonly contactId: string; readonly runId: string },
  now: number,
): ScopedQuery<unknown> {
  return workspace.update(
    emailGroups,
    { status: "stopped", stopReason: "rejected", decidedAt: now },
    and(
      inArray(emailGroups.status, ["reading", "approving"]),
      workspace.exists(
        emailGroupItems,
        and(
          eq(emailGroupItems.groupId, emailGroups.id),
          eq(emailGroupItems.contactId, email.contactId),
          eq(emailGroupItems.runId, email.runId),
        ),
      ),
    ),
  );
}

/**
 * Opens the groups that this rejection stopped again, as it is undone
 * (CR-222). One that another group took the place of stays stopped.
 */
export async function reopenGroupsQueries(
  workspace: ScopedRepository,
  review: { readonly contactId: string; readonly runId: string; readonly reviewedAt: number },
): Promise<ScopedQuery<unknown>[]> {
  const stopped = await workspace.select(emailGroups, {
    where: and(
      eq(emailGroups.status, "stopped"),
      eq(emailGroups.stopReason, "rejected"),
      eq(emailGroups.decidedAt, review.reviewedAt),
      workspace.exists(
        emailGroupItems,
        and(
          eq(emailGroupItems.groupId, emailGroups.id),
          eq(emailGroupItems.contactId, review.contactId),
          eq(emailGroupItems.runId, review.runId),
        ),
      ),
    ),
  });
  if (stopped.length === 0) return [];
  const reading = await workspace.select(emailGroups, {
    where: eq(emailGroups.status, "reading"),
  });
  const kind = (group: GroupRow) => `${group.campaignId}:${group.writtenWith}`;
  const taken = new Set(reading.map(kind));
  const ids = stopped.filter((group) => !taken.has(kind(group))).map(({ id }) => id);
  return ids.length === 0
    ? []
    : [
        workspace.update(
          emailGroups,
          { status: "reading", stopReason: null, decidedAt: null },
          and(inJsonList(emailGroups.id, ids), eq(emailGroups.status, "stopped")),
        ),
      ];
}

/** Takes an email that cannot be approved out of its groups, with the code of why. */
export async function leaveGroups(
  workspace: ScopedRepository,
  email: { readonly contactId: string; readonly runId: string },
  code: string,
): Promise<void> {
  await workspace.update(
    emailGroupItems,
    { leftReason: code },
    and(
      eq(emailGroupItems.contactId, email.contactId),
      eq(emailGroupItems.runId, email.runId),
      isNull(emailGroupItems.leftReason),
    ),
  );
}

/** The waiting emails among a group's, by `<contact>:<run>`, with when each was written. */
export async function stillApprovable(
  workspace: ScopedRepository,
  contactIds: readonly string[],
): Promise<Map<string, number>> {
  const rows = await workspace.select(angles, {
    where: and(inJsonList(angles.contactId, contactIds), approvableTogether(workspace)),
  });
  return new Map(rows.map((row) => [`${row.contactId}:${row.runId}`, row.writtenAt]));
}
