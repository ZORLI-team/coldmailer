/**
 * The workspace compliance footer for tests that enrol outside a campaign
 * (CR-123, FLOW-2): saved straight to D1, as the settings API would.
 */
import type { Id } from "@ce/core/ids";
import { settings } from "@ce/db";
import { db } from "../../mailboxes/fixtures/mailboxes-api.ts";

/** The footer the harness's workspaces end cold email with outside a campaign (CR-123, FLOW-2). */
export const WORKSPACE_FOOTER = Object.freeze({
  postalAddress: "Brightside Ltd, 1 Example Street, London",
  optOutLine: "Not for you? Reply stop and I will not write again.",
});

/** Saves the workspace's compliance footer, so a sequence may enrol outside a campaign. */
export async function complianceFooterFor(workspaceId: Id<"ws">): Promise<void> {
  const database = db();
  await database.batch([
    database
      .forWorkspace(workspaceId)
      .insert(
        settings,
        { section: "compliance_footer", value: WORKSPACE_FOOTER, updatedBy: null },
        { ignoreConflicts: true },
      ),
  ]);
}
