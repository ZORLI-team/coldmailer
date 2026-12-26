/**
 * What we have told the company (CR-124): each price, discount, term,
 * promise and next step, to whom and when, newest first, with a dialog to
 * add or correct one and a confirmation to remove it.
 */
import { COMMITMENT_TEXT_MAX_CHARACTERS } from "@ce/core/constants";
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  StatusChip,
  Textarea,
} from "@ce/ui";
import { useState, type SyntheticEvent } from "react";
import { formatDate } from "../../lib/format.ts";
import { t } from "../../messages/index.ts";
import { ConfirmDialog } from "../confirm-dialog.tsx";
import { ApiProblem } from "../problem/api-problem.tsx";
import { aw, type AccountWord } from "./messages.ts";
import {
  nameOf,
  peopleById,
  useMayChangeAccount,
  type Account,
  type AccountChanges,
  type Commitment,
  type CommitmentInput,
} from "./queries.ts";

const KINDS = ["price", "discount", "term", "promise", "next_step"] as const;
const NOBODY = "nobody";
const kindWord = (kind: string): AccountWord => `account.kind.${kind}` as AccountWord;

interface DialogProps {
  account: Account;
  changes: AccountChanges;
  editing: Commitment | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

function CommitmentDialog({ account, changes, editing, open, onOpenChange }: DialogProps) {
  const [kind, setKind] = useState<CommitmentInput["kind"]>(editing?.kind ?? "price");
  const [text, setText] = useState(editing?.text ?? "");
  const [person, setPerson] = useState(editing?.contactId ?? NOBODY);
  const people = account.people.flatMap((group) => group.people);
  const busy = changes.addCommitment.isPending || changes.updateCommitment.isPending;
  const done = {
    onSuccess: () => {
      onOpenChange(false);
    },
  };
  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    const contactId = person === NOBODY ? null : person;
    const body = { kind, text: text.trim(), contactId };
    if (editing === null)
      changes.addCommitment.mutate({ path: { id: account.companyId }, body }, done);
    else
      // Only what changed, so an address it was sent to and a confirmed figure stay.
      changes.updateCommitment.mutate(
        {
          path: { id: account.companyId, commitmentId: editing.id },
          body: {
            ...(kind === editing.kind ? {} : { kind }),
            ...(body.text === editing.text ? {} : { text: body.text }),
            ...(contactId === editing.contactId ? {} : { contactId }),
          },
        },
        done,
      );
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <form onSubmit={submit} aria-label={aw("account.told.dialogTitle")}>
          <DialogBody>
            <DialogTitle>
              {aw(editing === null ? "account.told.dialogTitle" : "account.told.dialogEdit")}
            </DialogTitle>
            <DialogDescription>{aw("account.told.dialogText")}</DialogDescription>
            <Field label={aw("account.told.kind")}>
              {(wiring) => (
                <Select
                  value={kind}
                  onValueChange={(value) => {
                    setKind(value as typeof kind);
                  }}
                >
                  <SelectTrigger {...wiring}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {KINDS.map((each) => (
                      <SelectItem key={each} value={each}>
                        {aw(kindWord(each))}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </Field>
            <Field label={aw("account.told.words")} hint={aw("account.told.wordsHint")}>
              <Textarea
                value={text}
                rows={3}
                maxLength={COMMITMENT_TEXT_MAX_CHARACTERS}
                onChange={(event) => {
                  setText(event.target.value);
                }}
              />
            </Field>
            <Field label={aw("account.told.person")}>
              {(wiring) => (
                <Select value={person} onValueChange={setPerson}>
                  <SelectTrigger {...wiring}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NOBODY}>{aw("account.told.nobody")}</SelectItem>
                    {people.map((each) => (
                      <SelectItem key={each.id} value={each.id}>
                        {nameOf(each, aw("account.people.noName"))}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </Field>
            <ApiProblem
              area="account"
              error={changes.addCommitment.error ?? changes.updateCommitment.error}
            />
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

export function Commitments({ account, changes }: { account: Account; changes: AccountChanges }) {
  const [editing, setEditing] = useState<Commitment | null>(null);
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<Commitment | null>(null);
  const people = peopleById(account);
  const mayChange = useMayChangeAccount();
  // An earlier try's problem is not carried into the next dialog.
  const clear = () => {
    changes.addCommitment.reset();
    changes.updateCommitment.reset();
    changes.removeCommitment.reset();
  };
  return (
    <section className="ce-account__section" aria-labelledby="account-told">
      <div className="ce-account__head">
        <h3 id="account-told" className="ui-heading">
          {aw("account.told.title")}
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
            {aw("account.told.add")}
          </Button>
        ) : null}
      </div>
      {account.commitments.length === 0 ? (
        <EmptyState title={aw("account.told.emptyTitle")} text={aw("account.told.emptyText")} />
      ) : (
        <ul className="ce-account__list">
          {account.commitments.map((item) => (
            <li key={item.id} className="ce-account__item">
              <div className="ce-account__line">
                <StatusChip tone={item.kind === "price" ? "accent" : "neutral"}>
                  {aw(kindWord(item.kind))}
                </StatusChip>
                <span>{item.text}</span>
              </div>
              <p className="ui-small ce-account__meta">
                {[
                  item.contactId === null && item.toAddress === null
                    ? null
                    : aw("account.told.to", {
                        person: nameOf(
                          item.contactId === null ? undefined : people.get(item.contactId),
                          item.toAddress ?? "",
                        ),
                      }),
                  formatDate(item.saidAt),
                  aw(item.source === "manual" ? "account.told.byHand" : "account.told.fromMail"),
                ]
                  .filter((part) => part !== null)
                  .join(" · ")}
              </p>
              <div className="ce-account__actions" hidden={!mayChange}>
                <Button
                  size="sm"
                  variant="quiet"
                  onClick={() => {
                    clear();
                    setEditing(item);
                  }}
                >
                  {aw("account.edit")}
                </Button>
                <Button
                  size="sm"
                  variant="quiet"
                  onClick={() => {
                    clear();
                    setRemoving(item);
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
        <CommitmentDialog
          key={editing?.id ?? "new"}
          account={account}
          changes={changes}
          editing={editing}
          open
          onOpenChange={(open) => {
            if (open) return;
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
        busy={changes.removeCommitment.isPending}
        problem={<ApiProblem area="account" error={changes.removeCommitment.error} />}
        onConfirm={() => {
          if (removing === null) return;
          changes.removeCommitment.mutate(
            { path: { id: account.companyId, commitmentId: removing.id } },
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
