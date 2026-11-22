/**
 * The new campaign wizard's fifth step (T-093): the companies it can write
 * to. Companies belong to the workspace, not to one campaign: they are
 * scored against the persona and wait in Review, where a person approves who
 * a campaign enrols (and the first campaign to reach a company holds it).
 * So this step says how many there are and offers to import or find more;
 * it can be passed, and it is done once the workspace has companies. With
 * companies there, it offers to research them with the persona (CR-121).
 */
import { Button } from "@ce/ui";
import { Link } from "@tanstack/react-router";
import { WizardFooter, WizardQuestion } from "../../../../components/wizard/wizard-frame.tsx";
import { rw } from "../../../review/components/messages.ts";
import { ResearchBody } from "../../../review/components/research/research-body.tsx";
import { ct } from "./messages.ts";
import type { StepProps } from "./step-props.ts";

export interface CompaniesStepProps extends StepProps {
  /** Companies on the first page of the workspace's list. */
  count: number;
  /** There are more pages. */
  more: boolean;
  personaName: string | null;
  /** The draft's persona, whose companies the step offers to research. */
  personaId?: string | null;
  onContinue: () => void;
}

export function CompaniesStep({
  count,
  more,
  personaName,
  personaId = null,
  onContinue,
  ...step
}: CompaniesStepProps) {
  const persona = personaName ?? ct("persona.unnamed");
  return (
    <WizardQuestion
      {...step}
      title={ct("companies.title")}
      text={ct("companies.text", { persona })}
      footer={
        <WizardFooter
          onBack={step.back}
          primary={
            <Button variant="primary" onClick={onContinue}>
              {count === 0 ? ct("companies.skip") : ct("companies.continue")}
            </Button>
          }
        />
      }
    >
      <p className="ui-body" role="status">
        {count === 0
          ? ct("companies.none")
          : ct(more ? "companies.countMore" : "companies.count", { count })}
      </p>
      <ul className="ce-wz-links">
        <li>
          <Link to="/companies/import" className="ce-wz-link">
            <span className="ce-wz-link__title">{ct("companies.import")}</span>
            <span className="ui-small ce-wz__muted">{ct("companies.importText")}</span>
          </Link>
        </li>
        <li>
          <Link to="/companies" className="ce-wz-link">
            <span className="ce-wz-link__title">{ct("companies.find")}</span>
            <span className="ui-small ce-wz__muted">{ct("companies.findText")}</span>
          </Link>
        </li>
      </ul>
      {count === 0 || personaId === null ? null : (
        <section className="ce-wz-research" aria-labelledby="wizard-research-title">
          <h2 id="wizard-research-title" className="ui-heading">
            {rw("research.wizard", { persona })}
          </h2>
          <p className="ui-small ce-wz__muted">{rw("research.wizardText")}</p>
          <ResearchBody personaId={personaId} />
        </section>
      )}
    </WizardQuestion>
  );
}
