/**
 * The figure fields of the Keep dialog (CR-133): a price's amount, currency
 * and unit, a discount's percent, or a term and its length; nothing for a
 * promise or a next step. `figure.ts` reads and checks what is typed.
 */
import {
  Field,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@ce/ui";
import type { ReactNode } from "react";
import {
  termCounts,
  TERMS,
  type CommitmentTerm,
  type FigureDraft,
  type FigureErrors,
  type FigureKind,
} from "./figure.ts";
import { aw, type AccountWord } from "./messages.ts";

interface FigureFieldsProps {
  kind: FigureKind;
  draft: FigureDraft;
  errors: FigureErrors;
  onChange: (draft: FigureDraft) => void;
}

const termWord = (term: CommitmentTerm): AccountWord => `account.figure.term.${term}`;
const shown = (word: AccountWord | undefined) => (word === undefined ? undefined : aw(word));

function FigureGroup({ children }: { children: ReactNode }) {
  return (
    <div className="ce-account__group">
      <p className="ui-small ce-account__meta">{aw("account.figure.hint")}</p>
      {children}
    </div>
  );
}

export function FigureFields({ kind, draft, errors, onChange }: FigureFieldsProps) {
  const set = (field: keyof FigureDraft) => (event: { target: { value: string } }) => {
    onChange({ ...draft, [field]: event.target.value });
  };
  if (kind === "price")
    return (
      <FigureGroup>
        <Field
          label={aw("account.figure.amount")}
          hint={aw("account.figure.amountHint")}
          error={shown(errors.amount)}
        >
          <Input inputMode="decimal" value={draft.amount} onChange={set("amount")} />
        </Field>
        <Field
          label={aw("account.figure.currency")}
          hint={aw("account.figure.currencyHint")}
          error={shown(errors.currency)}
        >
          <Input
            value={draft.currency}
            autoCapitalize="characters"
            autoComplete="off"
            onChange={set("currency")}
          />
        </Field>
        <Field label={aw("account.figure.unit")} hint={aw("account.figure.unitHint")}>
          <Input value={draft.unit} autoComplete="off" onChange={set("unit")} />
        </Field>
      </FigureGroup>
    );
  if (kind === "discount")
    return (
      <FigureGroup>
        <Field label={aw("account.figure.percent")} error={shown(errors.percent)}>
          <Input inputMode="decimal" value={draft.percent} onChange={set("percent")} />
        </Field>
      </FigureGroup>
    );
  if (kind === "term")
    return (
      <FigureGroup>
        <Field label={aw("account.figure.term")}>
          {(wiring) => (
            <Select
              value={draft.term}
              onValueChange={(value) => {
                onChange({ ...draft, term: value as CommitmentTerm });
              }}
            >
              <SelectTrigger {...wiring}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {TERMS.map((each) => (
                  <SelectItem key={each} value={each}>
                    {aw(termWord(each))}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
        <Field
          label={aw(`account.figure.length.${termCounts(draft.term)}`)}
          error={shown(errors.length)}
        >
          <Input inputMode="numeric" value={draft.length} onChange={set("length")} />
        </Field>
      </FigureGroup>
    );
  return null;
}
