/** What an offer wants from people (CR-254): the goal, and what we ask them to do. */
import { OFFER_TEXT_MAX_CHARACTERS } from "@ce/core/constants";
import { OFFER_GOALS } from "@ce/core/kinds";
import {
  Field,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Textarea,
} from "@ce/ui";
import { asksForMore, FIRST_GOAL, type OfferDraft } from "./draft.ts";
import { ofw } from "./messages.ts";

export interface GoalFieldsProps {
  draft: OfferDraft;
  onChange: (next: Partial<OfferDraft>) => void;
}

export function GoalFields({ draft, onChange }: GoalFieldsProps) {
  return (
    <>
      <Field label={ofw("offers.goal.label")} hint={ofw("offers.goal.hint")}>
        {(wiring) => (
          <Select
            value={draft.goal}
            onValueChange={(value) => {
              onChange({ goal: OFFER_GOALS.find((goal) => goal === value) ?? FIRST_GOAL });
            }}
          >
            <SelectTrigger {...wiring}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {OFFER_GOALS.map((goal) => (
                <SelectItem key={goal} value={goal}>
                  {ofw(`offers.goal.${goal}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </Field>
      {asksForMore(draft) ? (
        <Field label={ofw("offers.ask.label")} hint={ofw("offers.ask.hint")}>
          <Textarea
            rows={2}
            maxLength={OFFER_TEXT_MAX_CHARACTERS}
            value={draft.ask}
            onChange={(event) => {
              onChange({ ask: event.target.value });
            }}
          />
        </Field>
      ) : null}
    </>
  );
}
