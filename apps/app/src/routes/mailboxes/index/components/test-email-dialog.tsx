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
  Field,
  Input,
  RadioGroup,
  RadioGroupItem,
  toast,
} from "@ce/ui";
import { useId, useState, type SyntheticEvent } from "react";
import { ApiProblem } from "../../../../components/problem/api-problem.tsx";
import { t } from "../../../../messages/index.ts";
import { mxw } from "../../components/messages.ts";
import { useTestEmail, useTestSequences, type MailboxHealth } from "../queries.ts";

const SHORT = "short";
const FIRST = "1";

export function TestEmailDialog({
  mailbox,
  onClose,
}: {
  mailbox: MailboxHealth;
  onClose: () => void;
}) {
  const whatId = useId();
  const [what, setWhat] = useState(SHORT);
  const [position, setPosition] = useState(FIRST);
  const sequences = useTestSequences();
  const send = useTestEmail();
  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    send.mutate(
      {
        path: { id: mailbox.id },
        body: what === SHORT ? {} : { sequenceId: what, position: Number(position) },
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
            <div className="ce-field">
              <span id={whatId}>{mxw("mailboxes.test.what")}</span>
              <RadioGroup aria-labelledby={whatId} value={what} onValueChange={setWhat}>
                <RadioGroupItem value={SHORT} label={mxw("mailboxes.test.short")} />
                {(sequences.data?.items ?? []).map((sequence) => (
                  <RadioGroupItem key={sequence.id} value={sequence.id} label={sequence.name} />
                ))}
              </RadioGroup>
            </div>
            {what === SHORT ? null : (
              <Field
                label={mxw("mailboxes.test.position")}
                hint={mxw("mailboxes.test.positionHint")}
              >
                <Input
                  type="number"
                  min={FIRST}
                  step={FIRST}
                  required
                  value={position}
                  onChange={(event) => {
                    setPosition(event.target.value);
                  }}
                />
              </Field>
            )}
            <ApiProblem area="mailboxes" error={sequences.error ?? send.error} />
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
