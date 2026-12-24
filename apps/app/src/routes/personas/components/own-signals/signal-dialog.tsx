/**
 * Adding or editing a site signal of the workspace's own (CR-180): its
 * name, the words and addresses to look for, whether first emails may cite
 * it (off until turned on), and trying it on companies already researched.
 * Once saved with something new to look for, it offers to check them all.
 */
import {
  OWN_SIGNAL_NAME_MAX_CHARACTERS,
  OWN_SIGNAL_TERM_MAX_CHARACTERS,
  OWN_SIGNAL_TERM_MIN_CHARACTERS,
  OWN_SIGNAL_TERMS_MAX,
} from "@ce/core/constants";
import {
  Button,
  CheckboxField,
  Dialog,
  DialogBody,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
  Field,
  Input,
  Textarea,
  toast,
} from "@ce/ui";
import { useId, useState, type SyntheticEvent } from "react";
import { ApiProblem } from "../../../../components/problem/api-problem.tsx";
import {
  useOwnSignalChanges,
  type OwnSignal,
} from "../../../../components/site-signals/own-queries.ts";
import { t } from "../../../../messages/index.ts";
import { pew } from "../messages.ts";
import { CheckStored } from "./check-stored.tsx";
import { TrySignal, type SignalTerms } from "./try-signal.tsx";

const linesOf = (text: string) =>
  text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "");

function termsProblem({ words, addresses }: SignalTerms): string | undefined {
  const all = [...words, ...addresses];
  const limits = {
    max: OWN_SIGNAL_TERMS_MAX,
    low: OWN_SIGNAL_TERM_MIN_CHARACTERS,
    high: OWN_SIGNAL_TERM_MAX_CHARACTERS,
  };
  if (all.length > limits.max) return pew("personas.ownSignals.tooMany", { max: limits.max });
  if (all.some((each) => each.length < limits.low || each.length > limits.high))
    return pew("personas.ownSignals.length", { low: limits.low, high: limits.high });
  return undefined;
}

/** Saved: the companies researched before have not been checked for what it looks for now. */
function Saved({ signal, check }: { signal: OwnSignal; check: ChangesOf["check"] }) {
  return (
    <>
      <DialogBody>
        <DialogTitle>{pew("personas.ownSignals.saved", { name: signal.name })}</DialogTitle>
        <DialogDescription>{pew("personas.ownSignals.savedText")}</DialogDescription>
        <CheckStored id={signal.id} check={check} />
      </DialogBody>
      <DialogFooter>
        <DialogClose asChild>
          <Button type="button" variant="primary">
            {pew("personas.ownSignals.done")}
          </Button>
        </DialogClose>
      </DialogFooter>
    </>
  );
}
type ChangesOf = ReturnType<typeof useOwnSignalChanges>;

export function SignalDialog({
  editing,
  onClose,
}: {
  editing: OwnSignal | null;
  onClose: () => void;
}) {
  const changes = useOwnSignalChanges();
  const emailsHint = useId();
  const { create, update, archive } = changes;
  const [name, setName] = useState(editing?.name ?? "");
  const [words, setWords] = useState((editing?.words ?? []).join("\n"));
  const [addresses, setAddresses] = useState((editing?.addresses ?? []).join("\n"));
  const [inFirstEmails, setInFirstEmails] = useState(editing?.inFirstEmails ?? false);
  const [saved, setSaved] = useState<OwnSignal | null>(null);
  const terms = { words: linesOf(words), addresses: linesOf(addresses) };
  const problem = termsProblem(terms);
  const termsReady = problem === undefined && terms.words.length + terms.addresses.length > 0;
  const ready = name.trim() !== "" && termsReady;
  const busy = create.isPending || update.isPending || archive.isPending;
  const failed = [create, update, archive].find((each) => each.isError)?.error ?? null;

  const onSuccess = (signal: OwnSignal) => {
    if (signal.version !== editing?.version) {
      setSaved(signal);
      return;
    }
    toast(pew("personas.ownSignals.saved", { name: signal.name }));
    onClose();
  };
  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    // The dialog is drawn inside the persona's form, which must not be saved with it.
    event.stopPropagation();
    if (!ready || busy) return;
    archive.reset();
    const body = { name: name.trim(), ...terms, inFirstEmails };
    if (editing === null) create.mutate({ body }, { onSuccess });
    else update.mutate({ path: { signalId: editing.id }, body }, { onSuccess });
  };
  const remove = (signal: OwnSignal) => {
    update.reset();
    archive.mutate(
      { path: { signalId: signal.id } },
      {
        onSuccess: () => {
          toast(pew("personas.ownSignals.removed", { name: signal.name }));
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
        {saved === null ? (
          <form onSubmit={submit} aria-label={pew("personas.ownSignals.form")}>
            <DialogBody>
              <DialogTitle>
                {editing === null
                  ? pew("personas.ownSignals.add")
                  : pew("personas.ownSignals.edit", { name: editing.name })}
              </DialogTitle>
              <DialogDescription>{pew("personas.ownSignals.text")}</DialogDescription>
              <Field
                label={pew("personas.ownSignals.name")}
                hint={pew("personas.ownSignals.nameHint")}
              >
                <Input
                  value={name}
                  maxLength={OWN_SIGNAL_NAME_MAX_CHARACTERS}
                  onChange={(event) => {
                    setName(event.target.value);
                  }}
                />
              </Field>
              <Field
                label={pew("personas.ownSignals.words")}
                hint={pew("personas.ownSignals.wordsHint")}
                {...(problem === undefined ? {} : { error: problem })}
              >
                <Textarea
                  rows={3}
                  value={words}
                  onChange={(event) => {
                    setWords(event.target.value);
                  }}
                />
              </Field>
              <Field
                label={pew("personas.ownSignals.addresses")}
                hint={pew("personas.ownSignals.addressesHint")}
              >
                <Textarea
                  rows={2}
                  value={addresses}
                  spellCheck={false}
                  autoCapitalize="off"
                  onChange={(event) => {
                    setAddresses(event.target.value);
                  }}
                />
              </Field>
              <div>
                <CheckboxField
                  label={pew("personas.ownSignals.inEmails")}
                  aria-describedby={emailsHint}
                  checked={inFirstEmails}
                  onCheckedChange={(checked) => {
                    setInFirstEmails(checked === true);
                  }}
                />
                <p id={emailsHint} className="ui-small ce-persona__muted">
                  {pew("personas.ownSignals.inEmailsHint")}
                </p>
              </div>
              <TrySignal terms={terms} ready={termsReady} tryOut={changes.tryOut} />
              {editing === null ? null : <CheckStored id={editing.id} check={changes.check} />}
              {failed === null ? null : <ApiProblem area="siteSignals" error={failed} />}
            </DialogBody>
            <DialogFooter>
              {editing === null ? null : (
                <Button
                  type="button"
                  variant="quiet"
                  disabled={busy}
                  onClick={() => {
                    remove(editing);
                  }}
                >
                  {pew("personas.ownSignals.remove")}
                </Button>
              )}
              <DialogClose asChild>
                <Button type="button" disabled={busy}>
                  {t("app.cancel")}
                </Button>
              </DialogClose>
              <Button type="submit" variant="primary" busy={busy} disabled={busy || !ready}>
                {pew("personas.ownSignals.save")}
              </Button>
            </DialogFooter>
          </form>
        ) : (
          <Saved signal={saved} check={changes.check} />
        )}
      </DialogContent>
    </Dialog>
  );
}
