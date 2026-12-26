/** Approving one email of a group's sample (CR-185): into the group's campaign, then on to the next one. */
import { useNavigate } from "@tanstack/react-router";
import { toast } from "@ce/ui";
import { APP_ROUTES } from "@ce/core/app-routes";
import type { Decisions, EmailGroup, ReviewItem } from "../../queries.ts";
import { rw } from "../messages.ts";
import { emailSearch, isOpen, type OpenEmail } from "../open-email.ts";

type Approve = (item: ReviewItem, slots: Record<string, string> | null) => void;

/** The email to read after this one, or none. */
export const nextToRead = ({ sample }: EmailGroup, after?: OpenEmail): OpenEmail | undefined => {
  const at = sample.findIndex((email) => isOpen(email, after));
  const turned = [...sample.slice(at + 1), ...sample.slice(0, Math.max(at, 0))];
  return turned.find(({ state }) => state === "waiting");
};

/** Null outside a group that is being read. */
export function useApproveInGroup(
  group: EmailGroup | undefined,
  approve: Decisions["approve"],
): Approve | null {
  const navigate = useNavigate();
  if (group?.status !== "reading") return null;
  return (item, slots) => {
    approve.mutate(
      {
        path: { contactId: item.contactId },
        body: {
          runId: item.runId,
          writtenAt: item.writtenAt,
          ...(item.edit === null ? {} : { editedAt: item.edit.at }),
          campaignId: group.campaignId,
          ...(slots === null ? {} : { slots }),
        },
      },
      {
        onSuccess: () => {
          toast(rw("group.done", { name: item.contact.name ?? item.company.name }));
          const next = nextToRead(group, item);
          void navigate({
            to: APP_ROUTES.review,
            search: { group: group.id, ...(next === undefined ? {} : emailSearch(next)) },
          });
        },
      },
    );
  };
}
