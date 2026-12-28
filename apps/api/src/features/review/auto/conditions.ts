/**
 * The checklist's items about one email (CR-241), each one condition on the
 * `angles` row, so that the job that approves and the screen that says why
 * an email waits can never disagree.
 */
import {
  and,
  angleReviews,
  angles,
  contactEmails,
  contacts,
  desc,
  emailGroupItems,
  emailGroups,
  eq,
  fitScores,
  gte,
  isNotNull,
  isNull,
  ne,
  not,
  notInArray,
  or,
  type ScopedRepository,
  type SelectOptions,
} from "@ce/db";
import type { CampaignRow } from "../../campaigns/store.ts";
import { sellsFor } from "../groups/store.ts";
import { unreviewed } from "../store.ts";
import type { AutoRules } from "./rules.ts";

type Condition = NonNullable<SelectOptions["where"]>;

/**
 * Why an email is not approved automatically: `writing`, it failed a check
 * or was changed since; `score`; `address`, not valid, made from a
 * pattern, or given by an agent and not confirmed; `time_zone`, unknown; `group`, a person reads it, or stopped, in
 * a group; `refused`, it could not be approved; `persona`, not one the
 * person who turned this on may see; `campaign`, none is running; `read`,
 * too few of the campaign's emails read; `today`, the day's limit.
 */
export const AUTO_CHECKS = [
  "writing",
  "score",
  "address",
  "time_zone",
  "group",
  "refused",
  "persona",
  "campaign",
  "read",
  "today",
] as const;
export type AutoCheck = (typeof AUTO_CHECKS)[number];

/** Addresses nobody saw: made from the way the company writes them. */
const GUESSED = ["pattern", "finder"] as const;
/** An agent's word alone: never enough, whatever the checklist allows, until a person confirms it (CR-243). */
const UNCONFIRMED = ["agent"] as const;

const present = (...parts: Parameters<typeof and>): Condition => {
  const all = and(...parts);
  if (all === undefined) throw new TypeError("a checklist item without a condition");
  return all;
};

export const emailConditions = (
  workspace: ScopedRepository,
  rules: Pick<AutoRules, "minScore" | "allowGuessed">,
) =>
  ({
    writing: present(
      eq(angles.status, "ready"),
      isNull(angles.editedAt),
      isNotNull(angles.promptVersion),
    ),
    score: workspace.exists(
      fitScores,
      and(
        eq(fitScores.companyId, angles.companyId),
        eq(fitScores.personaId, angles.personaId),
        eq(fitScores.runId, angles.runId),
        eq(fitScores.status, "accepted"),
        gte(fitScores.score, rules.minScore),
      ),
    ),
    address: workspace.exists(
      contacts,
      and(
        eq(contacts.id, angles.contactId),
        workspace.exists(
          contactEmails,
          and(
            eq(contactEmails.address, contacts.email),
            eq(contactEmails.status, "valid"),
            notInArray(
              contactEmails.source,
              rules.allowGuessed ? [...UNCONFIRMED] : [...UNCONFIRMED, ...GUESSED],
            ),
          ),
        ),
      ),
    ),
    time_zone: workspace.exists(
      contacts,
      and(eq(contacts.id, angles.contactId), isNotNull(contacts.timeZone)),
    ),
    // One of an approved group that still waits left it for a reason.
    group: not(
      workspace.exists(
        emailGroupItems,
        and(
          eq(emailGroupItems.contactId, angles.contactId),
          eq(emailGroupItems.runId, angles.runId),
          eq(emailGroupItems.writtenAt, angles.writtenAt),
          or(
            isNotNull(emailGroupItems.leftReason),
            workspace.exists(
              emailGroups,
              and(eq(emailGroups.id, emailGroupItems.groupId), ne(emailGroups.status, "approved")),
            ),
          ),
        ),
      ),
    ),
    refused: isNull(angles.autoRefused),
  }) satisfies Partial<Record<AutoCheck, Condition>>;

/** The waiting emails that meet every item about the email itself. */
export const strongEmails = (
  workspace: ScopedRepository,
  rules: Pick<AutoRules, "minScore" | "allowGuessed">,
): Condition => present(unreviewed(workspace), ...Object.values(emailConditions(workspace, rules)));

/**
 * How many of the newest first emails that a person read for this campaign,
 * written with the same instructions, they approved in a row without a
 * change; at most `needed`. A change or a rejection starts the count again.
 * Flagged emails do not count: those must be changed.
 */
export async function readInARow(
  workspace: ScopedRepository,
  campaign: CampaignRow,
  writtenWith: string,
  needed: number,
): Promise<number> {
  const rows = await workspace.select(angleReviews, {
    where: and(
      eq(angleReviews.personaId, campaign.personaId),
      isNull(angleReviews.groupId),
      eq(angleReviews.automatic, false),
      workspace.exists(
        angles,
        and(
          eq(angles.contactId, angleReviews.contactId),
          eq(angles.runId, angleReviews.runId),
          eq(angles.promptVersion, writtenWith),
          eq(angles.status, "ready"),
          sellsFor(campaign),
        ),
      ),
    ),
    orderBy: [desc(angleReviews.reviewedAt)],
    limit: needed,
  });
  const other = rows.findIndex(({ decision, edited }) => decision !== "approved" || edited);
  return other === -1 ? rows.length : other;
}
