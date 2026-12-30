/**
 * An offer being edited (F-033): its name, one-liner, product address,
 * what it wants from people (CR-254), value props, proof points, what is not
 * offered and pricing policy; the person's agent can write
 * them from the product page instead (AC-F033-2, CR-186). Saving an offer that
 * exists writes a new version; earlier ones stay readable (AC-F033-1).
 * Problems are said by the field before anything is sent.
 */
import type { ApiError } from "@ce/client";
import { OFFER_TEXT_MAX_CHARACTERS } from "@ce/core/constants";
import { Button, CheckboxField, Field, Input, Textarea } from "@ce/ui";
import { useEffect, useState, type ReactNode, type SyntheticEvent } from "react";
import { ofw } from "./messages.ts";
import { asksForMore, FIRST_GOAL, problemsOf, type ListKey, type OfferDraft } from "./draft.ts";
import { useGoal } from "../../../components/goals/queries.ts";
import { GoalFields } from "./goal-fields.tsx";
import { ListField } from "./list-field.tsx";
import { ApiProblem } from "../../../components/problem/api-problem.tsx";
import { RoleLock } from "../../../components/role-lock.tsx";
import { t } from "../../../messages/index.ts";
import { OFFERS_UPDATE } from "@ce/core/permissions";
import { UnsavedGuard } from "../../../components/unsaved/unsaved-guard.tsx";
import { useUnsavedDraft } from "../../../components/unsaved/use-unsaved-draft.ts";

export interface OfferEditorProps {
  initial: OfferDraft;
  /** Discard changes also reads the latest saved version, so a newer one shows (CR-139). */
  onDiscard?: () => void;
  saveLabel: string;
  saving: boolean;
  error: ApiError | null;
  onSave: (draft: OfferDraft) => void;
  /** Told whether something here is not saved yet. */
  onDirty?: (dirty: boolean) => void;
  /** A new offer may be saved as it is (its problems are then said); an edit needs a change. */
  isNew?: boolean;
  /** Beside the form: the approved answers, for an offer that exists. */
  aside?: ReactNode;
}

const LISTS: readonly ListKey[] = ["valueProps", "proofPoints", "inReturn", "notOffered"];

export function OfferEditor(props: OfferEditorProps) {
  const { initial, saveLabel, saving, error, onSave, isNew = false, onDiscard, onDirty } = props;
  const [draft, setDraft] = useState(initial);
  const [tried, setTried] = useState(false);
  const problems = problemsOf(draft);
  const { goal } = useGoal(draft.goal);
  const asksMore = asksForMore(draft, goal?.sells ?? draft.goal === FIRST_GOAL);
  const { changed, dirty, submit } = useUnsavedDraft(draft, initial, error);
  useEffect(() => {
    onDirty?.(changed);
  }, [changed, onDirty]);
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
    submit();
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
        <RoleLock permission={OFFERS_UPDATE} text={t("offers.forbidden")}>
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
          <GoalFields draft={draft} asksMore={asksMore} onChange={change} />
          {LISTS.filter((key) => key !== "inReturn" || asksMore).map((key) => (
            <ListField
              key={key}
              legend={`offers.${key}.legend`}
              hint={`offers.${key}.hint`}
              item={`offers.${key}.item`}
              add={`offers.${key}.add`}
              remove={`offers.${key}.remove`}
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
        </RoleLock>
      </form>
      <div className="ce-offer__aside">{props.aside}</div>
    </div>
  );
}
