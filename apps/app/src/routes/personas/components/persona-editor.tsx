/**
 * A persona being edited (F-034), laid out as design/screens/Persona.dc.html:
 * its name and offer with the save action on top, then each part (who you
 * write to, seniority, companies, buying signals, skip when, pains,
 * keywords, negative keywords, site signals (CR-141), research) with the why note under it
 * (AC-F034-1). Saving a persona that exists writes a new version; saved
 * versions never change (AC-F034-2). Problems are said by the field before
 * anything is sent.
 */
import type { ApiError } from "@ce/client";
import { Button, CheckboxField, Field, Input } from "@ce/ui";
import { useEffect, useState, type SyntheticEvent } from "react";
import { pew } from "./messages.ts";
import { CompaniesField } from "./companies-field.tsx";
import { EMPTY_LINES, problemsOf, type LinePart, type PersonaDraft } from "./draft.ts";
import { LinePartField } from "./line-part-field.tsx";
import { OfferField } from "./offer-field.tsx";
import { ApiProblem } from "../../../components/problem/api-problem.tsx";
import { UnsavedGuard } from "../../../components/unsaved/unsaved-guard.tsx";
import { ResearchField } from "./research-field.tsx";
import { SeniorityField } from "./seniority-field.tsx";
import { SiteSignalsField } from "./site-signals-field.tsx";

export interface PersonaEditorProps {
  initial: PersonaDraft;
  /** Discard changes also reads the latest saved version, so a newer one shows (CR-139). */
  onDiscard?: () => void;
  /** The saved offer, named before the workspace's offers load. */
  offer: { id: string; name: string | null } | null;
  saveLabel: string;
  saving: boolean;
  error: ApiError | null;
  onSave: (draft: PersonaDraft, shared: boolean) => void;
  /** A new persona may be saved as it is and asks who sees it; an edit needs a change. */
  isNew?: boolean;
  /** Told whether something here is not saved yet. */
  onDirty?: (dirty: boolean) => void;
  /** The parts to show, for a screen that has them in tabs (CR-153); all of them without it. */
  section?: PersonaSection | undefined;
  /** Told which parts hold what a refused save has to fix. */
  onProblemIn?: (section: PersonaSection) => void;
}

/** Who fits (people and companies), or the signals and what research reads. */
export type PersonaSection = "fits" | "signals";

export function PersonaEditor(props: PersonaEditorProps) {
  const { initial, offer, saveLabel, saving, error, onSave, isNew = false } = props;
  const { onDiscard, onDirty, section, onProblemIn } = props;
  const [draft, setDraft] = useState(initial);
  const [shared, setShared] = useState(false);
  const [tried, setTried] = useState(false);
  // Off once saved, so the save's own navigation is not asked about.
  const [submitted, setSubmitted] = useState(false);
  const problems = problemsOf(draft);
  const changed = JSON.stringify(draft) !== JSON.stringify(initial);
  // A refused save saved nothing, so leaving asks again.
  const dirty = changed && (error !== null || !submitted);
  useEffect(() => {
    onDirty?.(changed);
  }, [changed, onDirty]);
  const problem = (key: string) => {
    const found = tried ? problems[key] : undefined;
    return found === undefined ? undefined : pew(found);
  };
  const change = (next: Partial<PersonaDraft>) => {
    setDraft({ ...draft, ...next });
    setSubmitted(false);
  };
  const onSubmit = (event: SyntheticEvent) => {
    event.preventDefault();
    setTried(true);
    const wrong = Object.keys(problems);
    if (wrong.length > 0) {
      const at = wrong.includes("employees") ? "fits" : "signals";
      // The name stands over both tabs; the rest is opened where it is.
      if (!wrong.includes("name")) onProblemIn?.(at);
      return;
    }
    setSubmitted(true);
    onSave(draft, shared);
  };
  const lines = (part: LinePart) => (
    <LinePartField
      part={part}
      value={draft[part] ?? EMPTY_LINES}
      onChange={(next) => {
        change({ [part]: next });
      }}
    />
  );
  const research = { maxPages: problem("maxPages") };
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
      <UnsavedGuard dirty={dirty} />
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
              onDiscard?.();
            }}
          >
            {pew("personas.editor.discard")}
          </Button>
        ) : null}
      </div>
      <div className="ce-persona__parts" hidden={section === "signals"}>
        {lines("titles")}
        {draft.untitled === undefined ? null : (
          <CheckboxField
            label={pew("personas.untitled")}
            checked={draft.untitled}
            onCheckedChange={(checked) => {
              change({ untitled: checked === true });
            }}
          />
        )}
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
        {lines("mustHaves")}
        {lines("disqualifiers")}
      </div>
      <div className="ce-persona__parts" hidden={section === "fits"}>
        {lines("signals")}
        {lines("pains")}
        {lines("keywords")}
        {lines("negatives")}
        <SiteSignalsField
          value={draft.siteSignals}
          onChange={(siteSignals) => {
            change({ siteSignals });
          }}
        />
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
