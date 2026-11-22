/** Error codes of ownership and sharing (F-013). */
import { defineErrorCode } from "@ce/core/errors";

export const OWNERSHIP_ERRORS = Object.freeze({
  unknownType: defineErrorCode("ownership.unknown_resource_type", {
    kind: "permanent",
    status: 400,
    description: "There is no such kind of resource.",
  }),
  scopeNotAllowed: defineErrorCode("ownership.scope_not_allowed", {
    kind: "permanent",
    status: 422,
    description: "This kind of resource cannot have that scope.",
  }),
  notOwner: defineErrorCode("ownership.not_owner", {
    kind: "permanent",
    status: 403,
    description: "Only the resource's owner can share or unshare it.",
  }),
  inUse: defineErrorCode("ownership.in_use", {
    kind: "permanent",
    status: 409,
    description:
      "A campaign uses this resource, so it stays shared. Remove it from the campaign first.",
  }),
  notAwaitingTransfer: defineErrorCode("ownership.not_awaiting_transfer", {
    kind: "permanent",
    status: 404,
    description: "This person has no items waiting for a new owner.",
  }),
  invalidRecipient: defineErrorCode("ownership.invalid_recipient", {
    kind: "permanent",
    status: 422,
    description: "Pick a current member of the workspace, other than the person who left.",
  }),
});
