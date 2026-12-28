/**
 * The mailbox tools (CR-163): saving signatures, sending yourself a test
 * email, testing where email lands (CR-252) and reading a mailbox on demand; one feature because each acts on
 * one connected mailbox a member may use.
 */
import type { ApiRoute } from "../../http/registry.ts";
import { listPlacementTestsRoute, startPlacementTestRoute } from "./http/placement-routes.ts";
import {
  listSignaturesRoute,
  saveSignatureRoute,
  sendTestEmailRoute,
  syncMailboxRoute,
} from "./http/routes.ts";

export { MAILBOX_TOOL_ERRORS } from "./errors.ts";
export { checkPlacementTests } from "./placement/check.ts";
export { setOwnAddress, type OwnAddress } from "./http/context.ts";

export const mailboxToolRoutes: readonly ApiRoute[] = [
  listSignaturesRoute,
  saveSignatureRoute,
  sendTestEmailRoute,
  syncMailboxRoute,
  listPlacementTestsRoute,
  startPlacementTestRoute,
];
