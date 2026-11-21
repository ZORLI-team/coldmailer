/**
 * The settings a call reads: the workspace's rules for members and spend
 * cap (`models`) and the instance's AI Gateway (`model_gateway`).
 */
import type { AiGateway } from "@ce/adapters/models";
import type { Id } from "@ce/core/ids";
import type { MemberRules } from "@ce/core/models";
import type { ModelsContext } from "./context.ts";
import { modelGatewaySection, modelsSection } from "./settings.ts";

export interface WorkspaceModelRules extends MemberRules {
  readonly monthlySpendCapUsd: number | null;
}

export async function modelRulesOf(
  context: ModelsContext,
  workspaceId: Id<"ws">,
): Promise<WorkspaceModelRules> {
  return await context.settings.forWorkspace(workspaceId).value(modelsSection);
}

/** The instance's AI Gateway, or null until an instance admin names one. */
export async function gatewayOf(context: ModelsContext): Promise<AiGateway | null> {
  const value = await context.settings.forInstance().value(modelGatewaySection);
  return value.accountId === null || value.gatewayId === null
    ? null
    : { accountId: value.accountId, gatewayId: value.gatewayId };
}
