/**
 * A sequence's name and steps being edited, beside its sending rules
 * (design/screens/Sequence.dc.html). Saving a sequence that exists writes a
 * new version, which new enrolments use; running ones keep theirs
 * (AC-F032-4). Problems are said by the field before anything is sent.
 */
import type { ApiError } from "@ce/client";
import { Button, Field, Input } from "@ce/ui";
import { useEffect, useState, type ReactNode, type SyntheticEvent } from "react";
import { SEQUENCE_STEP_DELAY_MAX_DAYS } from "@ce/core/constants";
import { sqw } from "./messages.ts";
import { problemsOf, type SequenceDraft } from "./draft.ts";
import { ApiProblem } from "../../../components/problem/api-problem.tsx";
import { StepsEditor } from "./steps-editor.tsx";
import { RoleLock } from "../../../components/role-lock.tsx";
import { t } from "../../../messages/index.ts";
import { CAMPAIGNS_LAUNCH } from "@ce/core/permissions";
import { UnsavedGuard } from "../../../components/unsaved/unsaved-guard.tsx";
import { useUnsavedDraft } from "../../../components/unsaved/use-unsaved-draft.ts";

export interface SequenceEditorProps {
  initial: SequenceDraft;
  /** Discard changes also reads the latest saved version, so a newer one shows (CR-139). */
  onDiscard?: () => void;
  saveLabel: string;
  saving: boolean;
  error: ApiError | null;
  onSave: (draft: SequenceDraft, saved: () => void) => void;
  /** The sending rules, shown beside the steps. */
  aside: ReactNode;
  /** Told whether something here is not saved yet. */
  onDirty?: (dirty: boolean) => void;
  /** A new sequence may be saved as it is (its problems are then said); an edit needs a change. */
  isNew?: boolean;
}

export function SequenceEditor({
  initial,
  saveLabel,
  saving,
  error,
  onSave,
  aside,
  isNew = false,
  onDiscard,
  onDirty,
}: SequenceEditorProps) {
  const [draft, setDraft] = useState(initial);
  const [tried, setTried] = useState(false);
  const problems = problemsOf(draft);
  const { changed, dirty, submit } = useUnsavedDraft(draft, initial, error);
  const onSubmit = (event: SyntheticEvent) => {
    event.preventDefault();
    setTried(true);
    if (Object.keys(problems).length > 0) return;
    submit();
    onSave(draft, () => {
      setTried(false);
    });
  };
  useEffect(() => {
    onDirty?.(changed);
  }, [changed, onDirty]);
  const nameProblem = tried ? problems["name"] : undefined;
  return (
    <div className="ce-sequence__layout">
      <form
        className="ce-sequence__main"
        aria-label={sqw("sequences.editor.label")}
        onSubmit={onSubmit}
        noValidate
      >
        <UnsavedGuard dirty={dirty} />
        <RoleLock permission={CAMPAIGNS_LAUNCH} text={t("sequences.forbidden")}>
          <Field
            label={sqw("sequences.editor.name")}
            error={nameProblem === undefined ? undefined : sqw(nameProblem)}
          >
            <Input
              value={draft.name}
              onChange={(event) => {
                setDraft({ ...draft, name: event.target.value });
              }}
            />
          </Field>
          <StepsEditor
            draft={draft}
            problems={Object.fromEntries(
              Object.entries(problems).map(([key, value]) => [
                key,
                sqw(value, { max: SEQUENCE_STEP_DELAY_MAX_DAYS }),
              ]),
            )}
            showProblems={tried}
            onChange={(steps) => {
              setDraft({ ...draft, steps });
            }}
          />
          <ApiProblem area="sequences" error={error} />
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
                {sqw("sequences.editor.discard")}
              </Button>
            ) : null}
          </div>
        </RoleLock>
      </form>
      <div className="ce-sequence__aside">{aside}</div>
    </div>
  );
}
