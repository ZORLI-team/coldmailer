/**
 * A persona being edited (F-034), laid out as design/screens/Persona.dc.html:
 * its name and offer with the save action on top, then each part (who you
 * write to, seniority, companies, buying signals, skip when, pains,
 * keywords, negative keywords, research) with the why note under it
 * (AC-F034-1). Saving a persona that exists writes a new version; saved
 * versions never change (AC-F034-2). Problems are said by the field before
 * anything is sent.
 */
import type { ApiError } from "@ce/client";
import { Button, CheckboxField, Field, Input } from "@ce/ui";
import { useEffect, useState, type SyntheticEvent } from "react";
import { pew } from "./messages.ts";
import { CompaniesField } from "./companies-field.tsx";
import { problemsOf, type LinePart, type PersonaDraft } from "./draft.ts";
import { LinePartField } from "./line-part-field.tsx";
import { OfferField } from "./offer-field.tsx";
import { ApiProblem } from "../../../components/problem/api-problem.tsx";
import { ResearchField } from "./research-field.tsx";
import { SeniorityField } from "./seniority-field.tsx";

export interface PersonaEditorProps {
  initial: PersonaDraft;
  /** The saved offer, named before the workspace's offers load. */
  offer: { id: string; name: string | null } | null;
  saveLabel: string;
  saving: boolean;
  error: ApiError | null;
  onSave: (draft: PersonaDraft, shared: boolean) => void;
  /** A new persona may be saved as it is and asks who sees it; an edit needs a change. */
  isNew?: boolean;
  /** A draft from the persona agent (T-045): it replaces the fields when it arrives. */
  proposal?: PersonaDraft | null;
  /** Told the fields as they are after each change, for the persona agent. */
  onDraftChange?: (draft: PersonaDraft) => void;
}

export function PersonaEditor(props: PersonaEditorProps) {
  const { initial, offer, saveLabel, saving, error, onSave, isNew = false } = props;
  const { proposal = null, onDraftChange } = props;
  const [draft, setDraft] = useState(proposal ?? initial);
  const [applied, setApplied] = useState(proposal);
  if (proposal !== applied) {
    setApplied(proposal);
    if (proposal !== null) setDraft(proposal);
  }
  useEffect(() => {
    onDraftChange?.(draft);
  }, [draft, onDraftChange]);
  const [shared, setShared] = useState(false);
  const [tried, setTried] = useState(false);
  const problems = problemsOf(draft);
  const changed = JSON.stringify(draft) !== JSON.stringify(initial);
  const problem = (key: string) => {
    const found = tried ? problems[key] : undefined;
    return found === undefined ? undefined : pew(found);
  };
  const change = (next: Partial<PersonaDraft>) => {
    setDraft({ ...draft, ...next });
  };
  const onSubmit = (event: SyntheticEvent) => {
    event.preventDefault();
    setTried(true);
    if (Object.keys(problems).length > 0) return;
    onSave(draft, shared);
  };
  const lines = (part: LinePart) => (
    <LinePartField
      part={part}
      value={draft[part]}
      onChange={(next) => {
        change({ [part]: next });
      }}
    />
  );
  const research = { maxPages: problem("maxPages"), fitThreshold: problem("fitThreshold") };
  return (
    <form
      className="ce-persona__form"
      aria-label={pew("personas.editor.label")}
      onSubmit={onSubmit}
      noValidate
    >
      <div className="ce-persona__top">
        <Field label={pew("personas.editor.name")} error={problem("name")}>
          <Input
            value={draft.name}
            onChange={(event) => {
              change({ name: event.target.value });
            }}
          />
        </Field>
        <OfferField
          value={draft.offerId}
          known={offer}
          onChange={(offerId) => {
            change({ offerId });
          }}
        />
      </div>
      {isNew ? (
        <CheckboxField
          label={pew("personas.editor.share")}
          checked={shared}
          onCheckedChange={(checked) => {
            setShared(checked === true);
          }}
        />
      ) : null}
      <ApiProblem area="personas" error={error} />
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
            }}
          >
            {pew("personas.editor.discard")}
          </Button>
        ) : null}
      </div>
      <div className="ce-persona__parts">
        {lines("titles")}
        <SeniorityField
          value={draft.seniority}
          onChange={(seniority) => {
            change({ seniority });
          }}
        />
        <CompaniesField
          value={draft.companies}
          problem={problem("employees")}
          onChange={(companies) => {
            change({ companies });
          }}
        />
        {lines("signals")}
        {lines("disqualifiers")}
        {lines("pains")}
        {lines("keywords")}
        {lines("negatives")}
        <ResearchField
          value={draft.research}
          problems={research}
          onChange={(next) => {
            change({ research: next });
          }}
        />
      </div>
    </form>
  );
}
