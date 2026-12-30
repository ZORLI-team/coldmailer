/** What an offer wants from people (CR-254): one of the workspace's goals (CR-255), and what we ask them to do. */
import { APP_ROUTES } from "@ce/core/app-routes";
import { OFFER_TEXT_MAX_CHARACTERS } from "@ce/core/constants";
import {
  Field,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Textarea,
  TextLink,
} from "@ce/ui";
import { Link } from "@tanstack/react-router";
import { useGoal, useGoals } from "../../../components/goals/queries.ts";
import type { OfferDraft } from "./draft.ts";
import { ofw } from "./messages.ts";

export interface GoalFieldsProps {
  draft: OfferDraft;
  /** Whether to ask what they do. */
  asksMore: boolean;
  onChange: (next: Partial<OfferDraft>) => void;
}

/** The goals an offer may take: those in use, and the one it has, archived or not. */
function useChoices(current: string): { key: string; name: string }[] {
  const goals = useGoals().data?.items ?? [];
  const { goal } = useGoal(current);
  return goals.some(({ key }) => key === current)
    ? goals
    : [...goals, { key: current, name: goal?.name ?? current }];
}

export function GoalFields({ draft, asksMore, onChange }: GoalFieldsProps) {
  const choices = useChoices(draft.goal);
  return (
    <>
      <Field label={ofw("offers.goal.label")} hint={ofw("offers.goal.hint")}>
        {(wiring) => (
          <Select
            value={draft.goal}
            onValueChange={(goal) => {
              onChange({ goal });
            }}
          >
            <SelectTrigger {...wiring}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {choices.map(({ key, name }) => (
                <SelectItem key={key} value={key}>
                  {name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </Field>
      <p className="ui-small ce-offer__muted">
        <TextLink asChild>
          <Link to={APP_ROUTES.goals}>{ofw("offers.goal.manage")}</Link>
        </TextLink>
      </p>
      {asksMore ? (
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
