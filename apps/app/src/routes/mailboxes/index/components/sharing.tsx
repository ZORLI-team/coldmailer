/**
 * Who sees a connected mailbox (AC-F013-2): its owner shares it with the
 * workspace, or makes it private again, after reading what that opens or
 * closes. It changes in place, through the ownership routes. A mailbox a
 * campaign sends from stays shared; the refusal links to those campaigns.
 */
import { toast, TextLink } from "@ce/ui";
import type { ApiError } from "@ce/client";
import { Link } from "@tanstack/react-router";
import { APP_ROUTES } from "@ce/core/app-routes";
import { ConfirmDialog } from "../../../../components/confirm-dialog.tsx";
import { ApiProblem } from "../../../../components/problem/api-problem.tsx";
import { useEveryCampaign } from "../../../../lib/every-page.ts";
import { mxw } from "../../components/messages.ts";
import type { MailboxHealth, Share } from "../queries.ts";

export interface SharingDialogProps {
  /** The mailbox to change, or null while nothing is asked. */
  mailbox: MailboxHealth | null;
  share: Share;
  onClose: () => void;
}

export function SharingDialog({ mailbox, share, onClose }: SharingDialogProps) {
  const shared = mailbox?.visibility === "shared";
  const address = mailbox?.address ?? "";
  return (
    <ConfirmDialog
      open={mailbox !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={mxw(shared ? "mailboxes.unshare.title" : "mailboxes.share.title", { address })}
      text={mxw(shared ? "mailboxes.unshare.text" : "mailboxes.share.text")}
      confirmLabel={mxw(shared ? "mailboxes.unshare.confirm" : "mailboxes.share.confirm")}
      busy={share.isPending}
      onConfirm={() => {
        if (mailbox === null) return;
        share.mutate(
          {
            path: { type: "mailbox", id: mailbox.id },
            body: { scope: shared ? "personal" : "shared" },
          },
          {
            onSettled: onClose,
            onSuccess: () => {
              toast(mxw(shared ? "mailboxes.unshare.done" : "mailboxes.share.done", { address }));
            },
          },
        );
      }}
    />
  );
}

const CAMPAIGN = "campaigns:";

/** The campaigns a refusal names (`usedBy`: "campaigns:<id>"). */
function campaignsIn(error: ApiError | null): string[] {
  const usedBy = error?.code === "ownership.in_use" ? error.details["usedBy"] : undefined;
  if (!Array.isArray(usedBy)) return [];
  return usedBy.flatMap((user: unknown) =>
    typeof user === "string" && user.startsWith(CAMPAIGN) ? [user.slice(CAMPAIGN.length)] : [],
  );
}

export function SharingProblem({ error }: { error: ApiError | null }) {
  const ids = campaignsIn(error);
  const campaigns = useEveryCampaign(ids.length > 0).data?.items;
  return (
    <>
      <ApiProblem area="mailboxes" error={error} />
      {ids.length === 0 ? null : (
        <p className="ui-small ce-mailboxes__actions">
          <span>{mxw("mailboxes.unshare.usedBy")}</span>
          {ids.map((id) => (
            <TextLink key={id} asChild>
              <Link to={APP_ROUTES.campaign} params={{ id }} search={{ tab: "settings" }}>
                {campaigns?.find((each) => each.id === id)?.name ??
                  mxw("mailboxes.unshare.campaign")}
              </Link>
            </TextLink>
          ))}
        </p>
      )}
    </>
  );
}
