/**
 * "Send me a test" (CR-163): one email from the mailbox to the person's own
 * sign-in address, either a short message that checks the mailbox or one of
 * a sequence's emails with sample values. The server picks the address, so
 * there is none to type here.
 */
import {
  Button,
  Dialog,
  DialogBody,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
  toast,
} from "@ce/ui";
import type { SyntheticEvent } from "react";
import { ApiProblem } from "../../../../components/problem/api-problem.tsx";
import { t } from "../../../../messages/index.ts";
import { mxw } from "../../components/messages.ts";
import { useTestEmail, type MailboxHealth } from "../queries.ts";
import { TestChoiceFields, useTestChoice } from "./test-choice.tsx";

export function TestEmailDialog({
  mailbox,
  onClose,
}: {
  mailbox: MailboxHealth;
  onClose: () => void;
}) {
  const choice = useTestChoice();
  const send = useTestEmail();
  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    send.mutate(
      {
        path: { id: mailbox.id },
        body: choice.body,
      },
      {
        onSuccess: ({ to, subject }) => {
          toast(mxw("mailboxes.test.sent", { to, subject }));
          onClose();
        },
      },
    );
  };
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent>
        <form onSubmit={submit}>
          <DialogBody>
            <DialogTitle>{mxw("mailboxes.test.title", { address: mailbox.address })}</DialogTitle>
            <DialogDescription>{mxw("mailboxes.test.text")}</DialogDescription>
            <TestChoiceFields choice={choice} />
            <ApiProblem area="mailboxes" error={choice.error ?? send.error} />
          </DialogBody>
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" disabled={send.isPending}>
                {t("app.cancel")}
              </Button>
            </DialogClose>
            <Button type="submit" variant="primary" busy={send.isPending} disabled={send.isPending}>
              {mxw("mailboxes.test.send")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
