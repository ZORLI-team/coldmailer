/**
 * The account's notes (CR-124): free text everyone who works the company
 * shares, newest first, each with its version, when it was saved and its
 * earlier versions; a dialog writes a new one or the next version.
 */
import { ACCOUNT_NOTE_MAX_CHARACTERS } from "@ce/core/constants";
import {
  Button,
  Dialog,
  DialogBody,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
  EmptyState,
  Field,
  Textarea,
  WhyDisclosure,
} from "@ce/ui";
import { useState, type SyntheticEvent } from "react";
import { formatDate } from "../../lib/format.ts";
import { t } from "../../messages/index.ts";
import { ConfirmDialog } from "../confirm-dialog.tsx";
import { aw } from "./messages.ts";
import type { Account, AccountChanges, Note } from "./queries.ts";

interface NoteDialogProps {
  account: Account;
  changes: AccountChanges;
  editing: Note | null;
  onClose: () => void;
}

function NoteDialog({ account, changes, editing, onClose }: NoteDialogProps) {
  const [text, setText] = useState(editing?.text ?? "");
  const busy = changes.addNote.isPending || changes.updateNote.isPending;
  const done = { onSuccess: onClose };
  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    if (editing === null)
      changes.addNote.mutate(
        { path: { id: account.companyId }, body: { text: text.trim() } },
        done,
      );
    else
      changes.updateNote.mutate(
        {
          path: { id: account.companyId, noteId: editing.id },
          body: { text: text.trim(), version: editing.version },
        },
        done,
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
        <form onSubmit={submit} aria-label={aw("account.notes.dialogTitle")}>
          <DialogBody>
            <DialogTitle>{aw("account.notes.dialogTitle")}</DialogTitle>
            <DialogDescription>{aw("account.notes.dialogText")}</DialogDescription>
            <Field label={aw("account.notes.words")}>
              <Textarea
                value={text}
                rows={5}
                maxLength={ACCOUNT_NOTE_MAX_CHARACTERS}
                onChange={(event) => {
                  setText(event.target.value);
                }}
              />
            </Field>
            {changes.addNote.isError || changes.updateNote.isError ? (
              <p role="alert">{aw("account.failed")}</p>
            ) : null}
          </DialogBody>
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" disabled={busy}>
                {t("app.cancel")}
              </Button>
            </DialogClose>
            <Button
              busy={busy}
              type="submit"
              variant="primary"
              disabled={busy || text.trim() === ""}
            >
              {aw("account.save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function Notes({ account, changes }: { account: Account; changes: AccountChanges }) {
  const [editing, setEditing] = useState<Note | null>(null);
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<Note | null>(null);
  return (
    <section className="ce-account__section" aria-labelledby="account-notes">
      <div className="ce-account__head">
        <h3 id="account-notes" className="ui-heading">
          {aw("account.notes.title")}
        </h3>
        <Button
          size="sm"
          variant="add"
          onClick={() => {
            setAdding(true);
          }}
        >
          {aw("account.notes.add")}
        </Button>
      </div>
      {account.notes.length === 0 ? (
        <EmptyState title={aw("account.notes.emptyTitle")} text={aw("account.notes.emptyText")} />
      ) : (
        <ul className="ce-account__list">
          {account.notes.map((note) => (
            <li key={note.id} className="ce-account__item">
              <p className="ce-account__note">{note.text}</p>
              <p className="ui-small ce-account__meta">
                {aw("account.notes.saved", {
                  version: note.version,
                  when: formatDate(note.changedAt),
                })}
              </p>
              {note.versions.length === 0 ? null : (
                <WhyDisclosure
                  summary={aw("account.notes.earlier", { count: note.versions.length })}
                >
                  <ul className="ce-account__list">
                    {note.versions.map((each) => (
                      <li key={each.version} className="ui-small">
                        {aw("account.notes.saved", {
                          version: each.version,
                          when: formatDate(each.changedAt),
                        })}
                        <p className="ce-account__note">{each.text}</p>
                      </li>
                    ))}
                  </ul>
                </WhyDisclosure>
              )}
              <div className="ce-account__actions">
                <Button
                  size="sm"
                  variant="quiet"
                  onClick={() => {
                    setEditing(note);
                  }}
                >
                  {aw("account.edit")}
                </Button>
                <Button
                  size="sm"
                  variant="quiet"
                  onClick={() => {
                    setRemoving(note);
                  }}
                >
                  {aw("account.remove")}
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {adding || editing !== null ? (
        <NoteDialog
          key={editing?.id ?? "new"}
          account={account}
          changes={changes}
          editing={editing}
          onClose={() => {
            setAdding(false);
            setEditing(null);
          }}
        />
      ) : null}
      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(open) => {
          if (!open) setRemoving(null);
        }}
        title={aw("account.removeTitle")}
        text={aw("account.removeText")}
        confirmLabel={aw("account.remove")}
        caution
        busy={changes.removeNote.isPending}
        onConfirm={() => {
          if (removing === null) return;
          changes.removeNote.mutate(
            { path: { id: account.companyId, noteId: removing.id } },
            {
              onSuccess: () => {
                setRemoving(null);
              },
            },
          );
        }}
      />
    </section>
  );
}
