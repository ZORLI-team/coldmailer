/**
 * Suggested from your sent mail (CR-131): commitments an agent
 * read in messages we sent that the fixed rules missed, or that re-reading
 * old mail found. Reply drafts ignore them until someone keeps one: Keep
 * opens a dialog to correct the words, the kind and the figure first (the
 * figure's own fields, prefilled from the suggestion and sent as `value`,
 * CR-133), Dismiss forgets it for good.
 * Shown only while some wait.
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
  Field,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  StatusChip,
  Textarea,
} from "@ce/ui";
import { useEffect, useRef, useState, type SyntheticEvent } from "react";
import { formatDate } from "../../lib/format.ts";
import { t } from "../../messages/index.ts";
import { ConfirmDialog } from "../confirm-dialog.tsx";
import { ApiProblem } from "../problem/api-problem.tsx";
import { figureDraftOf, readFigure, type FigureErrors } from "./figure.ts";
import { FigureFields } from "./figure-fields.tsx";
import { aw, type AccountWord } from "./messages.ts";
import {
  nameOf,
  peopleById,
  useMayChangeAccount,
  type Account,
  type AccountChanges,
  type CommitmentInput,
  type Suggestion,
} from "./queries.ts";

const KINDS = ["price", "discount", "term", "promise", "next_step"] as const;
const kindWord = (kind: string): AccountWord => `account.kind.${kind}` as AccountWord;

interface KeepProps {
  account: Account;
  changes: AccountChanges;
  suggestion: Suggestion;
  onClose: () => void;
}

function KeepDialog({ account, changes, suggestion, onClose }: KeepProps) {
  const [kind, setKind] = useState<CommitmentInput["kind"]>(suggestion.kind);
  const [text, setText] = useState(suggestion.text);
  const [figure, setFigure] = useState(() => figureDraftOf(suggestion.value ?? null));
  const [errors, setErrors] = useState<FigureErrors>({});
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    // The first field to fix takes focus, so its error is read out.
    if (Object.keys(errors).length > 0)
      form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [errors]);
  const busy = changes.keepSuggestion.isPending;
  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    const words = text.trim();
    const reading = readFigure(kind, figure);
    if (!reading.ok) {
      setErrors(reading.errors);
      return;
    }
    setErrors({});
    const body = {
      ...(kind === suggestion.kind ? {} : { kind }),
      ...(words === suggestion.text ? {} : { text: words }),
      value: reading.value,
    };
    changes.keepSuggestion.mutate(
      { path: { id: account.companyId, suggestionId: suggestion.id }, body },
      { onSuccess: onClose },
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
        <form ref={form} onSubmit={submit} aria-label={aw("account.suggested.keepTitle")}>
          <DialogBody>
            <DialogTitle>{aw("account.suggested.keepTitle")}</DialogTitle>
            <DialogDescription>{aw("account.suggested.keepText")}</DialogDescription>
            <Field label={aw("account.told.kind")}>
              {(wiring) => (
                <Select
                  value={kind}
                  onValueChange={(value) => {
                    setKind(value as typeof kind);
                    setErrors({});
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
            <Field label={aw("account.told.words")} hint={aw("account.suggested.wordsHint")}>
              <Textarea
                value={text}
                rows={3}
                maxLength={COMMITMENT_TEXT_MAX_CHARACTERS}
                onChange={(event) => {
                  setText(event.target.value);
                }}
              />
            </Field>
            <FigureFields
              kind={kind}
              draft={figure}
              errors={errors}
              onChange={(next) => {
                setFigure(next);
              }}
            />
            <ApiProblem area="account" error={changes.keepSuggestion.error} />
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
              {aw("account.suggested.keep")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function Suggestions({ account, changes }: { account: Account; changes: AccountChanges }) {
  const [keeping, setKeeping] = useState<Suggestion | null>(null);
  // Dismissing forgets it for good, so it asks first (CR-225).
  const [dismissing, setDismissing] = useState<Suggestion | null>(null);
  const mayChange = useMayChangeAccount();
  const people = peopleById(account);
  if (account.suggestions.length === 0) return null;
  return (
    <section className="ce-account__section" aria-labelledby="account-suggested">
      <h3 id="account-suggested" className="ui-heading">
        {aw("account.suggested.title")}
      </h3>
      <p className="ui-small ce-account__meta">{aw("account.suggested.text")}</p>
      <ul className="ce-account__list">
        {account.suggestions.map((item) => (
          <li key={item.id} className="ce-account__item">
            <div className="ce-account__line">
              <StatusChip tone="neutral" quiet>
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
                aw(
                  item.origin === "reread"
                    ? "account.suggested.byReread"
                    : "account.suggested.byAgent",
                ),
              ]
                .filter((part) => part !== null)
                .join(" · ")}
            </p>
            <div className="ce-account__actions ce-account__actions--decide" hidden={!mayChange}>
              <Button
                size="sm"
                aria-label={aw("account.suggested.keepOne", { text: item.text })}
                onClick={() => {
                  changes.keepSuggestion.reset();
                  setKeeping(item);
                }}
              >
                {aw("account.suggested.keep")}
              </Button>
              <Button
                size="sm"
                variant="quiet"
                aria-label={aw("account.suggested.dismissOne", { text: item.text })}
                onClick={() => {
                  changes.dismissSuggestion.reset();
                  setDismissing(item);
                }}
              >
                {aw("account.suggested.dismiss")}
              </Button>
            </div>
          </li>
        ))}
      </ul>
      <ConfirmDialog
        open={dismissing !== null}
        onOpenChange={(open) => {
          if (!open) setDismissing(null);
        }}
        title={aw("account.suggested.dismissTitle")}
        text={aw("account.suggested.dismissText")}
        confirmLabel={aw("account.suggested.dismiss")}
        caution
        busy={changes.dismissSuggestion.isPending}
        problem={<ApiProblem area="account" error={changes.dismissSuggestion.error} />}
        onConfirm={() => {
          if (dismissing === null) return;
          changes.dismissSuggestion.mutate(
            { path: { id: account.companyId, suggestionId: dismissing.id } },
            {
              onSuccess: () => {
                setDismissing(null);
              },
            },
          );
        }}
      />
      {keeping === null ? null : (
        <KeepDialog
          key={keeping.id}
          account={account}
          changes={changes}
          suggestion={keeping}
          onClose={() => {
            setKeeping(null);
          }}
        />
      )}
    </section>
  );
}
