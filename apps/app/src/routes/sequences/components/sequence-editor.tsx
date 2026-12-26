/**
 * A sequence's name and steps being edited, beside its sending rules
 * (design/screens/Sequence.dc.html). Saving a sequence that exists writes a
 * new version, which new enrolments use; running ones keep theirs
 * (AC-F032-4). Problems are said by the field before anything is sent.
 */
import type { ApiError } from "@ce/client";
import { Button, Field, Input } from "@ce/ui";
import { useState, type ReactNode, type SyntheticEvent } from "react";
import { SEQUENCE_STEP_DELAY_MAX_DAYS } from "@ce/core/constants";
import { sqw } from "./messages.ts";
import { problemsOf, type SequenceDraft } from "./draft.ts";
import { ApiProblem } from "../../../components/problem/api-problem.tsx";
import { StepsEditor } from "./steps-editor.tsx";
import { UnsavedGuard } from "../../../components/unsaved/unsaved-guard.tsx";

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
}: SequenceEditorProps) {
  const [draft, setDraft] = useState(initial);
  const [tried, setTried] = useState(false);
  // The fields as last sent to be saved: the save's own navigation is not asked about.
  const [submitted, setSubmitted] = useState<string | null>(null);
  const problems = problemsOf(draft);
  const changed = JSON.stringify(draft) !== JSON.stringify(initial);
  // A refused save saved nothing, so leaving asks again.
  const dirty = changed && (error !== null || JSON.stringify(draft) !== submitted);
  const onSubmit = (event: SyntheticEvent) => {
    event.preventDefault();
    setTried(true);
    if (Object.keys(problems).length > 0) return;
    setSubmitted(JSON.stringify(draft));
    onSave(draft, () => {
      setTried(false);
    });
  };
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
      </form>
      <div className="ce-sequence__aside">{aside}</div>
    </div>
  );
}
