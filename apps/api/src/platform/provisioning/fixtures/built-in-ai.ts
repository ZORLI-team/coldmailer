/**
 * Agents do the replies and the research in every workspace (CR-186). The
 * tests of the built-in AI, which stays until that AI is removed, start from
 * a workspace that switched them off; the tests of agents' work switch them
 * on, and `unattended.test.ts` checks what a workspace starts with.
 */
import type { Id } from "@ce/core/ids";
import { settings, type Database } from "@ce/db";

export async function keepBuiltInAi(db: Database, workspaceId: Id<"ws">): Promise<void> {
  await db.forWorkspace(workspaceId).insert(settings, {
    section: "agent_work",
    value: { replies: false, research: false, holdingReply: null },
    version: 1,
    updatedBy: "usr_test",
  });
}
