/**
 * A mailbox's sender details (CR-164): who its emails say they are from,
 * used as `{{sender_...}}` tags in emails, footers and signatures. Read-only
 * for people who may not change the mailbox's signature either.
 */
import { MERGE_TAG_VALUE_MAX_CHARACTERS } from "@ce/core/constants";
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
  Loading,
  toast,
} from "@ce/ui";
import { useState, type SyntheticEvent } from "react";
import { CustomTags } from "../../../../components/merge-tags/custom-tags.tsx";
import {
  useSaveSender,
  useSenderDetails,
  type SenderDetails,
} from "../../../../components/merge-tags/queries.ts";
import { filledTags, tagsReady, tagToken } from "../../../../components/merge-tags/tags.ts";
import { ApiProblem } from "../../../../components/problem/api-problem.tsx";
import { t } from "../../../../messages/index.ts";
import { mxw } from "../../components/messages.ts";
import type { MailboxHealth } from "../queries.ts";

const FIELDS = [
  { key: "name", label: "mailboxes.sender.name", tag: "sender_name", type: "text" },
  { key: "title", label: "mailboxes.sender.jobTitle", tag: "sender_title", type: "text" },
  { key: "phone", label: "mailboxes.sender.phone", tag: "sender_phone", type: "tel" },
  {
    key: "bookingLink",
    label: "mailboxes.sender.bookingLink",
    tag: "sender_booking_link",
    type: "url",
  },
] as const;

interface SenderDialogProps {
  mailbox: MailboxHealth;
  onClose: () => void;
}

function Heading({ address }: { address: string }) {
  return (
    <>
      <DialogTitle>{mxw("mailboxes.sender.title", { address })}</DialogTitle>
      <DialogDescription>{mxw("mailboxes.sender.text")}</DialogDescription>
    </>
  );
}

function SenderForm({ details, onClose }: { details: SenderDetails; onClose: () => void }) {
  const save = useSaveSender();
  const [draft, setDraft] = useState({
    name: details.name,
    title: details.title,
    phone: details.phone,
    bookingLink: details.bookingLink,
    tags: details.tags,
  });
  const { editable } = details;
  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    save.mutate(
      { path: { id: details.mailboxId }, body: { ...draft, tags: filledTags(draft.tags) } },
      {
        onSuccess: () => {
          toast(mxw("mailboxes.sender.saved"));
          onClose();
        },
      },
    );
  };
  return (
    <form onSubmit={submit}>
      <DialogBody>
        <Heading address={details.address} />
        {editable ? null : <p className="ui-small">{mxw("mailboxes.signature.readOnly")}</p>}
        <div className="ce-app-form">
          {FIELDS.map(({ key, label, tag, type }) => (
            <Field
              key={key}
              label={mxw(label)}
              hint={
                key === "name" && (details.displayName ?? "") !== ""
                  ? mxw("mailboxes.sender.nameHint", {
                      token: tagToken(tag),
                      name: details.displayName ?? "",
                    })
                  : mxw("mailboxes.sender.usedAs", { token: tagToken(tag) })
              }
            >
              <Input
                type={type}
                autoComplete="off"
                readOnly={!editable}
                maxLength={MERGE_TAG_VALUE_MAX_CHARACTERS}
                value={draft[key]}
                onChange={(event) => {
                  setDraft({ ...draft, [key]: event.target.value });
                }}
              />
            </Field>
          ))}
          <CustomTags
            level="mailbox"
            tags={draft.tags}
            readOnly={!editable}
            onChange={(tags) => {
              setDraft({ ...draft, tags });
            }}
          />
          <ApiProblem area="mailboxes" error={save.error} />
        </div>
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
            disabled={save.isPending || !tagsReady("mailbox", draft.tags)}
          >
            {mxw("mailboxes.sender.save")}
          </Button>
        ) : null}
      </DialogFooter>
    </form>
  );
}

export function SenderDialog({ mailbox, onClose }: SenderDialogProps) {
  const senders = useSenderDetails();
  const details = senders.data?.items.find((each) => each.mailboxId === mailbox.id);
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent>
        {details === undefined ? (
          <DialogBody>
            <Heading address={mailbox.address} />
            {senders.isPending ? (
              <Loading shape="row" label={mxw("mailboxes.sender.loading")} />
            ) : (
              <ApiProblem area="mailboxes" error={senders.error} />
            )}
          </DialogBody>
        ) : (
          <SenderForm details={details} onClose={onClose} />
        )}
      </DialogContent>
    </Dialog>
  );
}
