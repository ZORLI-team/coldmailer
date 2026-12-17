/**
 * The billing mode (T-087, AC-F050-4): the instance settings section
 * `billing`, saved with the version the screen loaded, so a change someone
 * else saved first is refused rather than lost.
 */
import { Button, RadioGroup, RadioGroupItem, toast } from "@ce/ui";
import { useState, type SyntheticEvent } from "react";
import { dt } from "./messages.ts";
import { ApiProblem } from "../../../../components/problem/api-problem.tsx";
import { BILLING_SECTION, type Deployment, type DeploymentChanges } from "../queries.ts";

type Mode = Deployment["billing"]["mode"];
const MODES: readonly Mode[] = ["self_host", "hosted"];

export function modeLabel(mode: string): string {
  return mode === "hosted" ? dt("billing.hosted") : dt("billing.self_host");
}

export interface BillingFormProps {
  billing: Deployment["billing"];
  save: DeploymentChanges["saveBilling"];
}

export function BillingForm({ billing, save }: BillingFormProps) {
  const [mode, setMode] = useState<Mode>(billing.mode);
  const onSubmit = (event: SyntheticEvent) => {
    event.preventDefault();
    save.mutate(
      { path: { section: BILLING_SECTION }, body: { value: { mode }, version: billing.version } },
      { onSuccess: () => toast(dt("billing.saved")) },
    );
  };
  return (
    <form className="ce-app-form" onSubmit={onSubmit} aria-label={dt("billing.title")}>
      <RadioGroup
        aria-label={dt("billing.label")}
        value={mode}
        onValueChange={(value) => {
          setMode(value === "hosted" ? "hosted" : "self_host");
        }}
      >
        {MODES.map((value) => (
          <RadioGroupItem key={value} value={value} label={modeLabel(value)} />
        ))}
      </RadioGroup>
      <ApiProblem area="deployment" title={dt("notSaved")} error={save.error} />
      <div className="ce-app-form__actions">
        <Button
          busy={save.isPending}
          type="submit"
          disabled={save.isPending || mode === billing.mode}
        >
          {dt("billing.save")}
        </Button>
      </div>
    </form>
  );
}
