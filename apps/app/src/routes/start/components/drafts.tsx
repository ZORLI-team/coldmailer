/**
 * The drafts to check (CR-151): the offer, the persona and the sequence, the
 * fields people correct most as inputs and the rest to read. Everything
 * else is edited on each one's own screen.
 */
import { PERSONA_LIST_ITEMS_MAX, PERSONA_TEXT_MAX_CHARACTERS } from "@ce/core/constants";
import {
  Button,
  Field,
  Input,
  Loading,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Textarea,
} from "@ce/ui";
import { TagInput } from "@ce/ui/patterns";
import { useEffect, useRef, useState, type SyntheticEvent } from "react";
import { ApiProblem, type ProblemError } from "../../../components/problem/api-problem.tsx";
import type { OfferInput } from "../../offers/queries.ts";
import { TITLE_SUGGESTIONS } from "../../personas/components/suggestions.ts";
import type { PersonaInput } from "../../personas/queries.ts";
import type { SequenceTemplate } from "../../sequences/components/template-picker/queries.ts";
import { sw, type StartKey } from "./messages.ts";
import type { Checked } from "./use-website-start.ts";

function Lines({ messageKey, values }: { messageKey: StartKey; values: readonly string[] }) {
  if (values.length === 0) return null;
  return (
    <div>
      <h3 className="ui-label">{sw(messageKey)}</h3>
      <ul className="ce-start__lines ui-body">
        {values.map((value) => (
          <li key={value}>{value}</li>
        ))}
      </ul>
    </div>
  );
}

function staffOf({ employeesMin: least, employeesMax: most }: PersonaInput["companies"]): string[] {
  if (least !== null && most !== null) return [sw("persona.staff.between", { least, most })];
  if (least !== null) return [sw("persona.staff.from", { least })];
  return most === null ? [] : [sw("persona.staff.to", { most })];
}

function missing(text: string): string | undefined {
  return text.trim() === "" ? sw("required") : undefined;
}

function PersonaDraft({
  persona,
  onChange,
}: {
  persona: PersonaInput;
  onChange: (persona: PersonaInput) => void;
}) {
  return (
    <>
      <Field label={sw("persona.name")} error={missing(persona.name)}>
        <Input
          value={persona.name}
          onChange={(event) => {
            onChange({ ...persona, name: event.target.value });
          }}
        />
      </Field>
      <Field
        label={sw("persona.titles")}
        error={persona.titles.values.length === 0 ? sw("required") : undefined}
      >
        <TagInput
          values={persona.titles.values}
          onChange={(values) => {
            onChange({ ...persona, titles: { ...persona.titles, values: [...values] } });
          }}
          suggestions={TITLE_SUGGESTIONS}
          removeLabel={(value) => sw("persona.titles.remove", { value })}
          addLabel={(text) => sw("persona.titles.add", { text })}
          suggestionsLabel={sw("persona.titles.suggestions")}
          maxItems={PERSONA_LIST_ITEMS_MAX}
          maxLength={PERSONA_TEXT_MAX_CHARACTERS}
        />
      </Field>
      <Lines messageKey="persona.industries" values={persona.companies.industries} />
      <Lines messageKey="persona.staff" values={staffOf(persona.companies)} />
      <Lines messageKey="persona.disqualifiers" values={persona.disqualifiers.values} />
    </>
  );
}

export interface DraftsProps {
  page: string;
  offer: OfferInput;
  persona: PersonaInput | null;
  readingPersona: boolean;
  personaError: ProblemError | null;
  onRetryPersona: (offer: OfferInput) => void;
  templates: readonly SequenceTemplate[];
  /** While the library loads, saving waits: saving then would leave the sequence out. */
  readingTemplates: boolean;
  templatesError: ProblemError | null;
  saveLabel: string;
  saving: boolean;
  onSave: (checked: Checked) => void;
}

export function Drafts(props: DraftsProps) {
  const { page, templates, readingPersona, readingTemplates, saving } = props;
  const reading = readingPersona || readingTemplates;
  const heading = useRef<HTMLHeadingElement>(null);
  const [offer, setOffer] = useState(props.offer);
  const [edited, setEdited] = useState<PersonaInput | null>(null);
  const [chosen, setChosen] = useState<string | null>(null);
  const persona = edited ?? props.persona;
  const template = templates.find((each) => each.id === chosen) ?? templates[0];
  useEffect(() => {
    heading.current?.focus();
  }, []);
  const complete =
    offer.name.trim() !== "" &&
    offer.oneLiner.trim() !== "" &&
    (persona === null || (persona.name.trim() !== "" && persona.titles.values.length > 0));
  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    if (complete && !saving && !reading)
      props.onSave({ offer, persona, sequenceId: template?.id ?? null });
  };
  return (
    <form className="ce-start__drafts" onSubmit={submit} noValidate>
      <div>
        <h2 className="ui-title" ref={heading} tabIndex={-1}>
          {sw("drafts")}
        </h2>
        <p className="ui-body ce-start__muted">{sw("drafts.text", { page })}</p>
      </div>
      <section className="ce-start__panel" aria-labelledby="start-offer">
        <h2 id="start-offer" className="ui-heading">
          {sw("offer")}
        </h2>
        <Field label={sw("offer.name")} error={missing(offer.name)}>
          <Input
            value={offer.name}
            onChange={(event) => {
              setOffer({ ...offer, name: event.target.value });
            }}
          />
        </Field>
        <Field label={sw("offer.oneLiner")} error={missing(offer.oneLiner)}>
          <Textarea
            rows={2}
            value={offer.oneLiner}
            onChange={(event) => {
              setOffer({ ...offer, oneLiner: event.target.value });
            }}
          />
        </Field>
        <Lines messageKey="offer.valueProps" values={offer.valueProps} />
        <Lines messageKey="offer.proofPoints" values={offer.proofPoints} />
      </section>
      <section className="ce-start__panel" aria-labelledby="start-persona">
        <h2 id="start-persona" className="ui-heading">
          {sw("persona")}
        </h2>
        {persona !== null ? (
          <PersonaDraft persona={persona} onChange={setEdited} />
        ) : readingPersona ? (
          <Loading shape="row" label={sw("progress.persona")} />
        ) : (
          <>
            <ApiProblem area="personas" error={props.personaError} />
            <p className="ui-body ce-start__muted">{sw("persona.failed")}</p>
            <div>
              <Button
                onClick={() => {
                  props.onRetryPersona(offer);
                }}
              >
                {sw("persona.retry")}
              </Button>
            </div>
          </>
        )}
      </section>
      {readingTemplates ? <Loading shape="row" label={sw("progress.sequence")} /> : null}
      <ApiProblem area="sequences" error={props.templatesError} />
      {template === undefined ? null : (
        <section className="ce-start__panel" aria-labelledby="start-sequence">
          <h2 id="start-sequence" className="ui-heading">
            {sw("sequence")}
          </h2>
          <Field
            label={sw("sequence.choose")}
            hint={sw("sequence.steps", {
              steps: template.steps.length,
              days: template.steps.reduce((total, step) => total + step.delayDays, 0),
            })}
          >
            {(wiring) => (
              <Select value={template.id} onValueChange={setChosen}>
                <SelectTrigger {...wiring}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {templates.map((each) => (
                    <SelectItem key={each.id} value={each.id}>
                      {each.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </Field>
        </section>
      )}
      <div className="ce-start__actions">
        <Button
          type="submit"
          variant="primary"
          busy={saving}
          disabled={saving || reading || !complete}
        >
          {saving ? sw("saving") : props.saveLabel}
        </Button>
      </div>
    </form>
  );
}
