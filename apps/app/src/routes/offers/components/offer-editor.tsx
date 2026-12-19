/**
 * An offer being edited (F-033): its name, one-liner, product address,
 * value props, proof points and pricing policy, beside the agent that
 * drafts them from the product page (AC-F033-2). Saving an offer that
 * exists writes a new version; earlier ones stay readable (AC-F033-1).
 * Problems are said by the field before anything is sent.
 */
import type { ApiError } from "@ce/client";
import { OFFER_TEXT_MAX_CHARACTERS } from "@ce/core/constants";
import { Button, CheckboxField, Field, Input, Textarea } from "@ce/ui";
import { useState, type ReactNode, type SyntheticEvent } from "react";
import { ofw } from "./messages.ts";
import type { OfferChanges } from "../queries.ts";
import { AgentDraft } from "./agent-draft.tsx";
import { draftOf, problemsOf, type ListKey, type OfferDraft } from "./draft.ts";
import { ListField } from "./list-field.tsx";
import { ApiProblem } from "../../../components/problem/api-problem.tsx";
import { UnsavedGuard } from "../../../components/unsaved/unsaved-guard.tsx";

export interface OfferEditorProps {
  initial: OfferDraft;
  /** Discard changes also reads the latest saved version, so a newer one shows (CR-139). */
  onDiscard?: () => void;
  saveLabel: string;
  saving: boolean;
  error: ApiError | null;
  onSave: (draft: OfferDraft) => void;
  agent: OfferChanges["draft"];
  /** A new offer may be saved as it is (its problems are then said); an edit needs a change. */
  isNew?: boolean;
  /** Shown under the agent: the approved answers, for an offer that exists. */
  aside?: ReactNode;
}

const LISTS: readonly { key: ListKey; prefix: "valueProps" | "proofPoints" }[] = [
  { key: "valueProps", prefix: "valueProps" },
  { key: "proofPoints", prefix: "proofPoints" },
];

export function OfferEditor(props: OfferEditorProps) {
  const { initial, saveLabel, saving, error, onSave, agent, isNew = false, onDiscard } = props;
  const [draft, setDraft] = useState(initial);
  const [tried, setTried] = useState(false);
  // The fields as last sent to be saved: the save's own navigation is not asked about.
  const [submitted, setSubmitted] = useState<string | null>(null);
  const problems = problemsOf(draft);
  const changed = JSON.stringify(draft) !== JSON.stringify(initial);
  const dirty = changed && JSON.stringify(draft) !== submitted;
  const problem = (key: string) => {
    const found = tried ? problems[key] : undefined;
    return found === undefined ? undefined : ofw(found);
  };
  const change = (next: Partial<OfferDraft>) => {
    setDraft({ ...draft, ...next });
  };
  const onSubmit = (event: SyntheticEvent) => {
    event.preventDefault();
    setTried(true);
    if (Object.keys(problems).length > 0) return;
    setSubmitted(JSON.stringify(draft));
    onSave(draft);
  };
  return (
    <div className="ce-offer__layout">
      <form
        className="ce-offer__main"
        aria-label={ofw("offers.editor.label")}
        onSubmit={onSubmit}
        noValidate
      >
        <UnsavedGuard dirty={dirty} />
        <Field label={ofw("offers.editor.name")} error={problem("name")}>
          <Input
            value={draft.name}
            onChange={(event) => {
              change({ name: event.target.value });
            }}
          />
        </Field>
        <Field
          label={ofw("offers.editor.oneLiner")}
          hint={ofw("offers.editor.oneLinerHint")}
          error={problem("oneLiner")}
        >
          <Textarea
            rows={2}
            maxLength={OFFER_TEXT_MAX_CHARACTERS}
            value={draft.oneLiner}
            onChange={(event) => {
              change({ oneLiner: event.target.value });
            }}
          />
        </Field>
        <Field
          label={ofw("offers.editor.productUrl")}
          hint={ofw("offers.editor.productUrlHint")}
          error={problem("productUrl")}
        >
          <Input
            type="url"
            inputMode="url"
            value={draft.productUrl}
            onChange={(event) => {
              change({ productUrl: event.target.value });
            }}
          />
        </Field>
        {LISTS.map(({ key, prefix }) => (
          <ListField
            key={key}
            legend={`offers.${prefix}.legend`}
            hint={`offers.${prefix}.hint`}
            item={`offers.${prefix}.item`}
            add={`offers.${prefix}.add`}
            remove={`offers.${prefix}.remove`}
            values={draft[key]}
            onChange={(values) => {
              change({ [key]: values });
            }}
          />
        ))}
        <Field
          label={ofw("offers.editor.pricing")}
          hint={ofw("offers.editor.pricingHint")}
          error={problem("pricingText")}
        >
          <Textarea
            rows={2}
            maxLength={OFFER_TEXT_MAX_CHARACTERS}
            value={draft.pricingText}
            onChange={(event) => {
              change({ pricingText: event.target.value });
            }}
          />
        </Field>
        <CheckboxField
          label={ofw("offers.editor.published")}
          checked={draft.pricingPublished}
          onCheckedChange={(checked) => {
            change({ pricingPublished: checked === true });
          }}
        />
        <ApiProblem area="offers" error={error} />
        <div className="ce-app-form__actions">
          <Button
            busy={saving}
            type="submit"
            variant="primary"
            disabled={saving || (!changed && !isNew)}
          >
            {saveLabel}
          </Button>
          {changed ? (
            <Button
              disabled={saving}
              onClick={() => {
                setDraft(initial);
                setTried(false);
                onDiscard?.();
              }}
            >
              {ofw("offers.editor.discard")}
            </Button>
          ) : null}
        </div>
      </form>
      <div className="ce-offer__aside">
        <AgentDraft
          draft={agent}
          initialAddress={initial.productUrl}
          onDrafted={(content) => {
            setDraft(draftOf(content));
            setTried(false);
          }}
        />
        {props.aside}
      </div>
    </div>
  );
}
