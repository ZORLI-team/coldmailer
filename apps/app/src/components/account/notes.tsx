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
  Notice,
  Textarea,
  WhyDisclosure,
} from "@ce/ui";
import { useState, type SyntheticEvent } from "react";
import { useAges } from "../../lib/ages.ts";
import { t } from "../../messages/index.ts";
import { ConfirmDialog } from "../confirm-dialog.tsx";
import { ApiProblem } from "../problem/api-problem.tsx";
import { aw } from "./messages.ts";
import { useMayChangeAccount, type Account, type AccountChanges, type Note } from "./queries.ts";

interface NoteDialogProps {
  account: Account;
  changes: AccountChanges;
  editing: Note | null;
  onClose: () => void;
}

function NoteDialog({ account, changes, editing, onClose }: NoteDialogProps) {
  const [text, setText] = useState(editing?.text ?? "");
  // A teammate's newer version, shown here: saving then replaces it, knowingly.
  const latest = account.notes.find((note) => note.id === editing?.id);
  const newer =
    editing !== null && latest !== undefined && latest.version > editing.version ? latest : null;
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
          body: { text: text.trim(), version: (newer ?? editing).version },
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
            {newer === null ? (
              <ApiProblem
                area="account"
                error={changes.addNote.error ?? changes.updateNote.error}
              />
            ) : (
              <Notice tone="caution" title={aw("account.notes.newerTitle")} role="alert">
                {aw("account.notes.newerText")}
                <p className="ce-account__note">{newer.text}</p>
              </Notice>
            )}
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
  const { age } = useAges();
  const [editing, setEditing] = useState<Note | null>(null);
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<Note | null>(null);
  const mayChange = useMayChangeAccount();
  // An earlier try's problem is not carried into the next dialog.
  const clear = () => {
    changes.addNote.reset();
    changes.updateNote.reset();
    changes.removeNote.reset();
  };
  return (
    <section className="ce-account__section" aria-labelledby="account-notes">
      <div className="ce-account__head">
        <h3 id="account-notes" className="ui-heading">
          {aw("account.notes.title")}
        </h3>
        {mayChange ? (
          <Button
            size="sm"
            variant="add"
            onClick={() => {
              clear();
              setAdding(true);
            }}
          >
            {aw("account.notes.add")}
          </Button>
        ) : null}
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
                  when: age(note.changedAt),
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
                          when: age(each.changedAt),
                        })}
                        <p className="ce-account__note">{each.text}</p>
                      </li>
                    ))}
                  </ul>
                </WhyDisclosure>
              )}
              <div className="ce-account__actions" hidden={!mayChange}>
                <Button
                  size="sm"
                  variant="quiet"
                  onClick={() => {
                    clear();
                    setEditing(note);
                  }}
                >
                  {aw("account.edit")}
                </Button>
                <Button
                  size="sm"
                  variant="quiet"
                  onClick={() => {
                    clear();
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
        problem={<ApiProblem area="account" error={changes.removeNote.error} />}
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
