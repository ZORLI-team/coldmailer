/**
 * A group whose every email was decided one by one is approved (CR-185):
 * nothing is left to approve together, and a new group may start.
 */
import { and, emailGroupItems, emailGroups, eq } from "@ce/db";
import type { PersonaViewer } from "../../personas/visible.ts";
import type { DecisionContext } from "../reject.ts";
import { move } from "./decide.ts";
import { emailsOf } from "./state.ts";
import type { GroupRow } from "./store.ts";

/** Ends the group if none of its emails waits; answers whether it did. */
export async function finishIfDecided(
  context: DecisionContext,
  member: PersonaViewer,
  group: GroupRow,
): Promise<boolean> {
  const emails = await emailsOf(context.runtime.db.forWorkspace(member.workspaceId), group);
  if (emails.some(({ state }) => state === "waiting")) return false;
  await move(context, member, group, { status: "approved" });
  return true;
}

/** Ends the groups being read whose last waiting email was this one. */
export async function finishGroupsOf(
  context: DecisionContext,
  member: PersonaViewer,
  email: { readonly contactId: string; readonly runId: string },
): Promise<void> {
  const workspace = context.runtime.db.forWorkspace(member.workspaceId);
  const groups = await workspace.select(emailGroups, {
    where: and(
      eq(emailGroups.status, "reading"),
      workspace.exists(
        emailGroupItems,
        and(
          eq(emailGroupItems.groupId, emailGroups.id),
          eq(emailGroupItems.contactId, email.contactId),
          eq(emailGroupItems.runId, email.runId),
        ),
      ),
    ),
  });
  for (const group of groups) await finishIfDecided(context, member, group);
}
