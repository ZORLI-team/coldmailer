/**
 * Editing a signature (CR-163): a mailbox's, or, with no mailbox, the
 * person's own, used for mailboxes that have none. Saved empty, it is
 * removed. It may use the company's and the mailbox's merge tags (CR-164). A mailbox's is read-only for people who may not change it.
 */
import { SIGNATURE_MAX_CHARACTERS } from "@ce/core/constants";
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
  Loading,
  Textarea,
  toast,
} from "@ce/ui";
import { useState, type SyntheticEvent } from "react";
import { ApiProblem } from "../../../../components/problem/api-problem.tsx";
import { TagPicker } from "../../../../components/merge-tags/tag-items.tsx";
import { withSlot } from "../../../sequences/components/slots.ts";
import { t } from "../../../../messages/index.ts";
import { mxw } from "../../components/messages.ts";
import { useSignatures, useSignatureSave, type MailboxHealth } from "../queries.ts";

const SIGNATURE_ROWS = 6;

export interface SignatureDialogProps {
  /** Null for the person's own signature. */
  mailbox: MailboxHealth | null;
  onClose: () => void;
}

function SignatureForm({
  mailbox,
  saved,
  editable,
  onClose,
}: SignatureDialogProps & { saved: string; editable: boolean }) {
  const [text, setText] = useState(saved);
  const save = useSignatureSave();
  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    save.mutate(
      { body: { mailboxId: mailbox?.id ?? null, text } },
      {
        onSuccess: (signature) => {
          toast(
            mxw(
              signature.text === "" ? "mailboxes.signature.removed" : "mailboxes.signature.saved",
            ),
          );
          onClose();
        },
      },
    );
  };
  return (
    <form onSubmit={submit}>
      <DialogBody>
        <Heading mailbox={mailbox} />
        <Field
          label={mxw("mailboxes.signature.label")}
          hint={
            editable
              ? mxw("mailboxes.signature.hint", { max: SIGNATURE_MAX_CHARACTERS })
              : mxw("mailboxes.signature.readOnly")
          }
        >
          <Textarea
            rows={SIGNATURE_ROWS}
            maxLength={SIGNATURE_MAX_CHARACTERS}
            readOnly={!editable}
            value={text}
            onChange={(event) => {
              setText(event.target.value);
            }}
          />
        </Field>
        {editable ? (
          <TagPicker
            field={mxw("mailboxes.signature.field")}
            onPick={(token) => {
              setText(withSlot(text, token));
            }}
          />
        ) : null}
        <ApiProblem area="mailboxes" error={save.error} />
      </DialogBody>
      <DialogFooter>
        <DialogClose asChild>
          <Button type="button" disabled={save.isPending}>
            {t("app.cancel")}
          </Button>
        </DialogClose>
        {editable ? (
          <Button
            type="submit"
            variant="primary"
            busy={save.isPending}
            disabled={save.isPending || text === saved}
          >
            {mxw("mailboxes.signature.save")}
          </Button>
        ) : null}
      </DialogFooter>
    </form>
  );
}

function Heading({ mailbox }: { mailbox: MailboxHealth | null }) {
  return (
    <>
      <DialogTitle>
        {mailbox === null
          ? mxw("mailboxes.signature.ownTitle")
          : mxw("mailboxes.signature.title", { address: mailbox.address })}
      </DialogTitle>
      <DialogDescription>
        {mxw(mailbox === null ? "mailboxes.signature.ownText" : "mailboxes.signature.text")}
      </DialogDescription>
    </>
  );
}

export function SignatureDialog({ mailbox, onClose }: SignatureDialogProps) {
  const signatures = useSignatures();
  const signature = signatures.data?.items.find((each) => each.mailboxId === (mailbox?.id ?? null));
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent>
        {signatures.isSuccess ? (
          <SignatureForm
            mailbox={mailbox}
            saved={signature?.text ?? ""}
            editable={signature?.editable ?? false}
            onClose={onClose}
          />
        ) : (
          <DialogBody>
            <Heading mailbox={mailbox} />
            {signatures.isError ? (
              <ApiProblem area="mailboxes" error={signatures.error} />
            ) : (
              <Loading shape="row" label={mxw("mailboxes.signature.loading")} />
            )}
          </DialogBody>
        )}
      </DialogContent>
    </Dialog>
  );
}
