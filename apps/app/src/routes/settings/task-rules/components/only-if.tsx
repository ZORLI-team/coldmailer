/** When a rule applies (CR-185): the labels of a reply, and the personas and campaigns it is about. */
import { CheckboxField, Notice } from "@ce/ui";
import { useCampaigns } from "../../../campaigns/queries.ts";
import { usePersonas } from "../../../personas/queries.ts";
import { useTaskTypes } from "../../../tasks/queries.ts";
import { RULE_LABELS, type RuleDraft } from "./draft.ts";
import { trw } from "./messages.ts";
import { Picks } from "./picks.tsx";

interface Named {
  readonly id: string;
  readonly name: string;
}

/** The choices, and those picked before that are no longer there, so they can be unticked. */
const choices = (items: readonly Named[], picked: readonly string[]) => [
  ...items.map(({ id, name }) => ({ value: id, label: name })),
  ...picked
    .filter((id) => !items.some((item) => item.id === id))
    .map((id) => ({ value: id, label: trw("goneChoice") })),
];

export interface OnlyIfProps {
  draft: RuleDraft;
  change: (change: Partial<RuleDraft>) => void;
}

function About({ draft, change }: OnlyIfProps) {
  const personas = usePersonas();
  const campaigns = useCampaigns();
  return (
    <>
      {personas.data === undefined || personas.data.items.length === 0 ? null : (
        <Picks
          label={trw("personas")}
          options={choices(personas.data.items, draft.personaIds)}
          picked={draft.personaIds}
          onChange={(personaIds) => {
            change({ personaIds });
          }}
        />
      )}
      {campaigns.data === undefined || campaigns.data.items.length === 0 ? null : (
        <Picks
          label={trw("campaigns")}
          options={choices(campaigns.data.items, draft.campaignIds)}
          picked={draft.campaignIds}
          onChange={(campaignIds) => {
            change({ campaignIds });
          }}
        />
      )}
      {personas.isError || campaigns.isError ? (
        <Notice tone="caution">{trw("choicesFailed")}</Notice>
      ) : null}
    </>
  );
}

export function OnlyIf({ draft, change }: OnlyIfProps) {
  const types = useTaskTypes().data?.items ?? [];
  const off = types.some(
    (type) => (type.key === "read_reply" || type.key === "answer_reply") && !type.on,
  );
  const reply = draft.start === "reply_labelled";
  const needsAgents = reply && (draft.wantsToSee || draft.answerWaits) && off;
  return (
    <section className="ce-task-type__part" aria-label={trw("group.onlyIf")}>
      <h2 className="ui-title">{trw("group.onlyIf")}</h2>
      <p className="ui-small">{trw("group.onlyIfText")}</p>
      {reply ? (
        <>
          <Picks
            label={trw("labels")}
            options={RULE_LABELS.map((value) => ({ value, label: value }))}
            picked={draft.labels}
            onChange={(labels) => {
              change({ labels });
            }}
          />
          <CheckboxField
            label={trw("wantsToSee")}
            checked={draft.wantsToSee}
            onCheckedChange={(checked) => {
              change({ wantsToSee: checked === true });
            }}
          />
        </>
      ) : null}
      {needsAgents ? (
        <Notice tone="caution" title={trw("needsAgents")}>
          {trw("needsAgentsText")}
        </Notice>
      ) : null}
      <About draft={draft} change={change} />
    </section>
  );
}
