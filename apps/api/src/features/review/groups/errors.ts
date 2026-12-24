/** Error codes of first emails approved in groups (CR-185). */
import { defineErrorCode } from "@ce/core/errors";

export const EMAIL_GROUP_ERRORS = Object.freeze({
  notFound: defineErrorCode("email_group.not_found", {
    kind: "permanent",
    status: 404,
    description: "There is no such group of first emails in this workspace.",
  }),
  tooFew: defineErrorCode("email_group.too_few", {
    kind: "permanent",
    status: 422,
    description:
      "Fewer than two first emails of this campaign and version can be approved together. Approve them one by one.",
  }),
  wrongState: defineErrorCode("email_group.wrong_state", {
    kind: "permanent",
    status: 409,
    description: "The group is not in a state where this can be done; read it again.",
  }),
  sampleUnread: defineErrorCode("email_group.sample_unread", {
    kind: "permanent",
    status: 409,
    description:
      "Some emails of the sample are not approved yet. Read and approve each one, then approve the rest.",
  }),
  editsUnanswered: defineErrorCode("email_group.edits_unanswered", {
    kind: "permanent",
    status: 409,
    description:
      "An email of the sample was changed before it was approved. Say that the change is only for that email (`editsOnlyThere`), or stop the group.",
  }),
  noAgents: defineErrorCode("email_group.no_agents", {
    kind: "permanent",
    status: 409,
    description:
      "Emails are written again by the workspace's agents, and first emails are not given to agents now. Switch that on in Settings, Task types, or read the emails one by one.",
  }),
});
