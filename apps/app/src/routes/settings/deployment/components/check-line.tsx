/**
 * A section's "Test" button and what its last test said (T-087): passed,
 * failed or not set up, with the reason the API gave; or that the test
 * itself could not run, with the reference to quote.
 */
import { Button, StatusChip } from "@ce/ui";
import { knownProblem } from "../../../../components/problem/api-problem.tsx";
import { t } from "../../../../messages/index.ts";
import { dt } from "./messages.ts";
import type { CheckResult, CheckState } from "../queries.ts";

export interface CheckLineProps {
  /** The section's name, for the button's accessible name. */
  name: string;
  state: CheckState | undefined;
  /** What a passing test found, in words. */
  passed: (details: CheckResult["details"]) => string;
  onRun: () => void;
}

const CHIP = {
  pass: { tone: "positive", label: "result.pass" },
  fail: { tone: "critical", label: "result.fail" },
  off: { tone: "caution", label: "result.off" },
} as const;

function Outcome({ state, passed }: Pick<CheckLineProps, "state" | "passed">) {
  if (state === undefined || state.running) return null;
  if (state.error !== null)
    return (
      <span className="ce-app-settings__text" role="alert">
        <StatusChip tone="critical">{dt("result.fail")}</StatusChip>
        <span className="ui-small">
          {dt("result.error")} {knownProblem(state.error.code, "deployment")}
          {state.error.correlationId === null ? null : (
            <span className="ce-app-reference">
              {t("errors.reference", { id: state.error.correlationId })}
            </span>
          )}
        </span>
      </span>
    );
  if (state.result === null) return null;
  const { status, details, problem } = state.result;
  const chip = CHIP[status];
  return (
    <span className="ce-app-settings__text" role="status">
      <StatusChip tone={chip.tone}>{dt(chip.label)}</StatusChip>
      <span className="ui-small">{problem === null ? passed(details) : problem.message}</span>
    </span>
  );
}

export function CheckLine({ name, state, passed, onRun }: CheckLineProps) {
  const running = state?.running === true;
  return (
    <div className="ce-app-settings__row ce-deployment__check">
      <Outcome state={state} passed={passed} />
      <Button aria-label={dt("test.named", { name })} disabled={running} onClick={onRun}>
        {running ? dt("test.busy") : dt("test")}
      </Button>
    </div>
  );
}
