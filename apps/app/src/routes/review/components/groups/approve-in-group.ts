/** Approving one email of a group's sample (CR-185): into the group's campaign, then on to the next one. */
import { toast } from "@ce/ui";
import type { Decisions, EmailGroup, ReviewItem } from "../../queries.ts";
import { rw } from "../messages.ts";
import type { GoOn } from "../use-go-on.ts";
import type { OpenEmail } from "../open-email.ts";

type Approve = (item: ReviewItem, slots: Record<string, string> | null) => void;

/** The first email of the sample still to read, or none. */
export const nextToRead = ({ sample }: EmailGroup): OpenEmail | undefined =>
  sample.find(({ state }) => state === "waiting");

/** Null outside a group that is being read. */
export function useApproveInGroup(
  group: EmailGroup | undefined,
  approve: Decisions["approve"],
  goOn: GoOn,
): Approve | null {
  if (group?.status !== "reading") return null;
  return (item, slots) => {
    // The promise: the next email takes this one's place before a callback would run.
    approve
      .mutateAsync({
        path: { contactId: item.contactId },
        body: {
          runId: item.runId,
          writtenAt: item.writtenAt,
          ...(item.edit === null ? {} : { editedAt: item.edit.at }),
          campaignId: group.campaignId,
          ...(slots === null ? {} : { slots }),
        },
      })
      .then(
        () => {
          toast(rw("group.done", { name: item.contact.name ?? item.company.name }));
          goOn.next();
        },
        // Shown in the pane, from the change's own error.
        () => undefined,
      );
  };
}
