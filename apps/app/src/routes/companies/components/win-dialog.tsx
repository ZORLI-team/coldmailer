/**
 * Recording a win (CR-255): who did it, for which goal, and what happened.
 * One that is not true yet can be left to an agent to look for, when the
 * goal says how. One they did before can be recorded once more (CR-259).
 */
import { WIN_NOTE_MAX_CHARACTERS } from "@ce/core/constants";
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
import { useState, type SyntheticEvent } from "react";
import { useGoals } from "../../../components/goals/queries.ts";
import { ApiProblem } from "../../../components/problem/api-problem.tsx";
import { t } from "../../../messages/index.ts";
import { Choose } from "../../tasks/components/choose.tsx";
import { useWinChanges, useWins, type Company } from "../queries.ts";
import { cow } from "./messages.ts";

const WHOLE_COMPANY = "company";

interface Choice {
  readonly value: string;
  readonly label: string;
}

function Pick(props: {
  label: string;
  value: string;
  options: readonly Choice[];
  onChange: (value: string) => void;
}) {
  const { label, value, options, onChange } = props;
  return (
    <Field label={label}>
      {(wiring) => <Choose wiring={wiring} value={value} options={options} onChange={onChange} />}
    </Field>
  );
}

export function WinDialog({ company, onClose }: { company: Company; onClose: () => void }) {
  const goals = useGoals();
  const { record } = useWinChanges();
  const wins = useWins(company.id);
  const [who, setWho] = useState(
    company.people.length === 1 ? (company.people[0]?.id ?? WHOLE_COMPANY) : WHOLE_COMPANY,
  );
  const [goalKey, setGoalKey] = useState("");
  const [winKey, setWinKey] = useState("");
  const [waiting, setWaiting] = useState(false);
  const [again, setAgain] = useState(false);
  const [link, setLink] = useState("");
  const [note, setNote] = useState("");
  const goal = goals.data?.items.find(({ key }) => key === goalKey);
  const win = goal?.wins.find(({ key }) => key === winKey);
  const mayWait = win !== undefined && win.check !== null;
  const happened = !(mayWait && waiting);
  const mayRepeat =
    happened &&
    wins.data?.items.some(
      (each) =>
        each.status === "won" &&
        each.goal === goalKey &&
        each.win === winKey &&
        (each.contactId ?? WHOLE_COMPANY) === who,
    ) === true;
  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    if (win === undefined) return;
    record.mutate(
      {
        body: {
          ...(who === WHOLE_COMPANY ? { companyId: company.id } : { contactId: who }),
          goal: goalKey,
          win: winKey,
          happened,
          ...(mayRepeat && again ? { again } : {}),
          ...(link.trim() === "" ? {} : { link: link.trim() }),
          ...(note.trim() === "" ? {} : { note: note.trim() }),
        },
      },
      {
        onSuccess: () => {
          toast(cow(happened ? "wins.dialog.saved" : "wins.dialog.savedWaiting"));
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
        <form onSubmit={submit} aria-label={cow("wins.dialog.title")}>
          <DialogBody>
            <DialogTitle>{cow("wins.dialog.title")}</DialogTitle>
            <DialogDescription>{cow("wins.dialog.text")}</DialogDescription>
            <Pick
              label={cow("wins.dialog.who")}
              value={who}
              options={[
                { value: WHOLE_COMPANY, label: cow("wins.wholeCompany") },
                ...company.people.map(({ id, name, email }) => ({
                  value: id,
                  label: name ?? email ?? cow("companies.people.noName"),
                })),
              ]}
              onChange={setWho}
            />
            <Pick
              label={cow("wins.dialog.goal")}
              value={goalKey}
              options={(goals.data?.items ?? []).map(({ key, name }) => ({
                value: key,
                label: name,
              }))}
              onChange={(key) => {
                setGoalKey(key);
                setWinKey("");
              }}
            />
            {goal === undefined ? null : goal.wins.length === 0 ? (
              <p className="ui-small">{cow("wins.dialog.noWins")}</p>
            ) : (
              <Pick
                label={cow("wins.dialog.win")}
                value={winKey}
                options={goal.wins.map(({ key, name }) => ({ value: key, label: name }))}
                onChange={setWinKey}
              />
            )}
            {mayWait ? (
              <CheckboxField
                label={cow("wins.dialog.waiting")}
                checked={waiting}
                onCheckedChange={(checked) => {
                  setWaiting(checked === true);
                }}
              />
            ) : null}
            {mayRepeat ? (
              <CheckboxField
                label={cow("wins.dialog.again")}
                checked={again}
                onCheckedChange={(checked) => {
                  setAgain(checked === true);
                }}
              />
            ) : null}
            <Field label={cow("wins.dialog.link")} hint={cow("wins.dialog.linkHint")}>
              <Input
                type="url"
                inputMode="url"
                pattern="https://.+"
                value={link}
                onChange={(event) => {
                  setLink(event.target.value);
                }}
              />
            </Field>
            <Field label={cow("wins.dialog.note")}>
              <Textarea
                rows={2}
                value={note}
                maxLength={WIN_NOTE_MAX_CHARACTERS}
                onChange={(event) => {
                  setNote(event.target.value);
                }}
              />
            </Field>
            <ApiProblem area="companies" error={goals.error ?? record.error} />
          </DialogBody>
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" disabled={record.isPending}>
                {t("app.cancel")}
              </Button>
            </DialogClose>
            <Button
              type="submit"
              variant="primary"
              busy={record.isPending}
              disabled={record.isPending || win === undefined}
            >
              {cow("wins.dialog.save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
