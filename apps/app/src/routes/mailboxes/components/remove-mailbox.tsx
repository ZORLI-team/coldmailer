/**
 * Removing a mailbox (AC-F018-4): what it does is said first. Offered to the
 * one who connected it, in its menu on Mailboxes and while connecting one.
 */
import { useRemoveMailbox } from "@ce/client";
import { toast } from "@ce/ui";
import { useQueryClient } from "@tanstack/react-query";
import { ConfirmDialog } from "../../../components/confirm-dialog.tsx";
import { ApiProblem } from "../../../components/problem/api-problem.tsx";
import { mt } from "../connect/components/messages.ts";

const SHOWN_IN = ["listMailboxes", "getMailboxHealth", "listWaitingEmails"];

export function RemoveMailbox({
  mailbox,
  onClose,
}: {
  mailbox: { readonly id: string; readonly address: string };
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const remove = useRemoveMailbox({
    onSuccess: () =>
      Promise.all(SHOWN_IN.map((key) => queryClient.invalidateQueries({ queryKey: [key] }))),
  });
  const { id, address } = mailbox;
  return (
    <ConfirmDialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={mt("mailboxConnect.removeTitle", { address })}
      text={mt("mailboxConnect.removeText")}
      confirmLabel={mt("mailboxConnect.remove")}
      caution
      busy={remove.isPending}
      problem={<ApiProblem area="mailboxConnect" error={remove.error} />}
      onConfirm={() => {
        remove.mutate(
          { path: { id } },
          {
            onSuccess: () => {
              toast(mt("mailboxConnect.removed", { address }));
              onClose();
            },
          },
        );
      }}
    />
  );
}
