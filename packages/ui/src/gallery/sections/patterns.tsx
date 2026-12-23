import { useState } from "react";
import { ActionCard, ActionCardGrid } from "../../components/action-card.tsx";
import { CheckCards, ChoiceCards } from "../../components/choice-cards.tsx";
import { Combobox } from "../../components/combobox.tsx";
import { Field } from "../../components/field.tsx";
import { TagInput } from "../../components/tag-input.tsx";
import { TextLink } from "../../components/text-link.tsx";
import {
  WizardProgress,
  WizardSteps,
  type WizardStepItem,
} from "../../components/wizard-steps.tsx";
import { Wordmark } from "../../components/wordmark.tsx";
import { GallerySection, type SectionProps } from "./section.tsx";

type StepId = "offer" | "persona" | "sequence" | "mailboxes" | "review";

const STEPS: readonly WizardStepItem<StepId>[] = [
  { id: "offer", title: "Offer", done: true, openable: true },
  { id: "persona", title: "Persona", done: true, openable: true },
  { id: "sequence", title: "Sequence", done: false, openable: true },
  { id: "mailboxes", title: "Mailboxes", done: false, optional: true, openable: false },
  { id: "review", title: "Review", done: false, openable: false },
];
const STEP_WORDS = { optional: "optional", done: "done" };

function Choices({ prefix }: SectionProps) {
  const [persona, setPersona] = useState<string | null>("finance");
  const [mailboxes, setMailboxes] = useState<string[]>(["jo"]);
  return (
    <div className="ce-ui-gallery__stack">
      <ChoiceCards
        legend={`Persona (${prefix})`}
        options={[
          {
            value: "finance",
            title: "Agency finance lead",
            detail: "Owns cash flow at a 20 to 80 person agency.",
          },
          { value: "ops", title: "Operations director", detail: "Runs delivery and tooling." },
          {
            value: "none",
            title: "Founder",
            detail: "No persona yet: write one first.",
            disabled: true,
          },
        ]}
        value={persona}
        onChange={setPersona}
      />
      <CheckCards
        legend={`Mailboxes (${prefix})`}
        options={[
          { value: "jo", title: "jo@trybrightside.co", detail: "Warmed up: 40 a day." },
          { value: "sam", title: "sam@trybrightside.co", detail: "Day 3 of warming up: 8 a day." },
        ]}
        values={mailboxes}
        onChange={setMailboxes}
      />
    </div>
  );
}

const ZONES = [
  { value: "Europe/London", label: "London, United Kingdom", detail: "GMT" },
  { value: "Asia/Kolkata", label: "Kolkata, India", detail: "GMT+5:30" },
  { value: "America/New_York", label: "New York, United States", detail: "GMT-5" },
];
const TITLES = ["Founder", "Head of Finance", "Operations Director", "Studio Manager"];

function Pickers() {
  const [zone, setZone] = useState("Asia/Kolkata");
  const [titles, setTitles] = useState<readonly string[]>(["Founder", "Head of Finance"]);
  return (
    <div className="ce-ui-gallery__grid">
      <Field label="Prospect's time zone">
        {(control) => (
          <Combobox
            {...control}
            options={ZONES}
            value={zone}
            onValueChange={setZone}
            placeholder="Choose a time zone"
            searchLabel="Search time zones"
            emptyText="No time zone matches."
            clearLabel="Not known"
          />
        )}
      </Field>
      <Field label="Job titles" hint="Press Enter after each one.">
        {(control) => (
          <TagInput
            {...control}
            values={titles}
            onChange={setTitles}
            suggestions={TITLES}
            removeLabel={(value) => `Remove ${value}`}
            addLabel={(text) => `Add “${text}”`}
            suggestionsLabel="Suggested titles"
          />
        )}
      </Field>
    </div>
  );
}

export function PatternsSection({ prefix }: SectionProps) {
  const [current, setCurrent] = useState<StepId>("sequence");
  return (
    <>
      <GallerySection title="Wordmark">
        <div className="ce-ui-gallery__row">
          <Wordmark />
          <Wordmark href={`#${prefix}-top`} />
        </div>
      </GallerySection>
      <GallerySection title="TextLink">
        <p className="ui-body">
          Each claim points to{" "}
          <TextLink href={`#${prefix}-letter`}>a quote saved from their site</TextLink>.
        </p>
        <div className="ce-ui-gallery__row">
          <TextLink standalone size="label" href={`#${prefix}-guide`}>
            Full guide
          </TextLink>
          <TextLink
            standalone
            size="label"
            href="https://example.com/"
            external
            externalHint="(opens in a new tab)"
          >
            Cloudflare dashboard
          </TextLink>
        </div>
      </GallerySection>
      <GallerySection title="ActionCard">
        <ActionCardGrid>
          <li>
            <ActionCard
              primary
              title="Open your workspace"
              detail="Connect a mailbox and write your first offer."
            />
          </li>
          <li>
            <ActionCard title="Invite your team" detail="Members and roles, in Settings." />
          </li>
          <li>
            <ActionCard
              asChild
              title="Check the deployment"
              detail="Every part of this instance, tested."
            >
              <a href={`#${prefix}-deployment`} />
            </ActionCard>
          </li>
        </ActionCardGrid>
      </GallerySection>
      <GallerySection title="WizardSteps">
        <nav aria-label={`Campaign steps (${prefix})`}>
          <WizardSteps row steps={STEPS} current={current} onOpen={setCurrent} words={STEP_WORDS} />
        </nav>
        <nav aria-label={`Setup steps (${prefix})`}>
          <WizardSteps steps={STEPS} current={current} onOpen={setCurrent} words={STEP_WORDS} />
        </nav>
        <WizardProgress
          steps={STEPS}
          current={current}
          onOpen={setCurrent}
          words={STEP_WORDS}
          text={`Step ${String(STEPS.findIndex((step) => step.id === current) + 1)} of 5 · Sequence`}
          barLabel={`Campaign progress (${prefix})`}
          allLabel="All steps"
          navLabel={`All campaign steps (${prefix})`}
        />
      </GallerySection>
      <GallerySection title="ChoiceCards and CheckCards">
        <Choices prefix={prefix} />
      </GallerySection>
      <GallerySection title="Combobox and TagInput">
        <Pickers />
      </GallerySection>
    </>
  );
}
