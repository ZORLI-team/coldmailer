/**
 * Revoking a mailbox's tokens at the provider (docs/REFERENCE.md, Token
 * lifecycle: Removed): asked of the provider's connector, whose answer is
 * parsed with zod. A provider that fails or cannot be reached does not stop
 * the removal: the tokens are wiped from the vault anyway, and the failure
 * is logged by code and reported as not revoked.
 */
import { toAppError } from "@ce/core/errors";
import type { MailboxesContext } from "../context.ts";
import { revokeOutcomeSchema, type OAuthConnector, type RevokeRequest } from "./connector.ts";

/** True when the provider revoked the token. */
export async function revokeQuietly(
  context: Pick<MailboxesContext, "logger">,
  connector: OAuthConnector,
  request: RevokeRequest,
): Promise<boolean> {
  try {
    const outcome = revokeOutcomeSchema.parse(await connector.revoke(request));
    if (outcome.kind !== "revoked")
      context.logger.warn("token not revoked at the provider", { outcome: outcome.kind });
    return outcome.kind === "revoked";
  } catch (error) {
    const { code, kind } = toAppError(error);
    context.logger.warn("token not revoked at the provider", { code, kind });
    return false;
  }
}
