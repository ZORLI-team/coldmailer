/**
 * The new campaign wizard's fifth step (T-093): the companies it can write
 * to. Companies belong to the workspace, not to one campaign: they are
 * scored against the persona and wait in Review, where a person approves who
 * a campaign enrols (and the first campaign to reach a company holds it).
 * So this step says how many there are and offers to import or find more;
 * it can be passed, and it is done once the workspace has companies.
 */
import { Button } from "@ce/ui";
import { ActionCard, ActionCardGrid } from "@ce/ui/patterns";
import { Link } from "@tanstack/react-router";
import { WizardFooter, WizardQuestion } from "../../../../components/wizard/wizard-frame.tsx";
import { ct } from "./messages.ts";
import type { StepProps } from "./step-props.ts";

export interface CompaniesStepProps extends StepProps {
  /** Companies on the first page of the workspace's list. */
  count: number;
  /** There are more pages. */
  more: boolean;
  personaName: string | null;
  onContinue: () => void;
}

export function CompaniesStep({
  count,
  more,
  personaName,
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
      <ActionCardGrid>
        <li>
          <ActionCard asChild title={ct("companies.import")} detail={ct("companies.importText")}>
            <Link to="/companies/import" />
          </ActionCard>
        </li>
        <li>
          <ActionCard asChild title={ct("companies.find")} detail={ct("companies.findText")}>
            <Link to="/companies" />
          </ActionCard>
        </li>
      </ActionCardGrid>
    </WizardQuestion>
  );
}
