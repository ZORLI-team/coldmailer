/**
 * The setup bar above a step's screen (CR-151): which step this is, whether
 * it is done, and the way straight to the next one, so setting up does not
 * go back through Home between steps. Shown while the tab is working through
 * the steps (`lib/setup-path-mode.ts`) and until a campaign launches.
 */
import { Button } from "@ce/ui";
import { Link, useRouterState } from "@tanstack/react-router";
import { useEffect } from "react";
import { setupPathMode } from "../../../lib/setup-path-mode.ts";
import { useHomeReads, useSetsUp } from "../queries.ts";
import { ht } from "./messages.ts";
import { stepAfter, stepOfScreen } from "./setup-path-steps.ts";
import { StepAnchor } from "./step-link.tsx";
import { allAnswered, homeSteps } from "./steps.ts";
import "../../../styles/screens/setup-path.css";

export function SetupPath() {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const reads = useHomeReads();
  const setsUp = useSetsUp();
  const steps = allAnswered(reads) ? homeSteps(reads) : [];
  const launched = steps.some((step) => step.id === "campaign" && step.status === "done");
  useEffect(() => {
    if (launched) setupPathMode.stop();
  }, [launched]);
  const step = stepOfScreen(pathname, steps);
  if (setsUp !== true || step === null || launched) return null;
  const next = stepAfter(step, steps);
  const done = step.status === "done";
  return (
    <section className="ce-setup-path" aria-label={ht("path.label")}>
      <p className="ui-body ce-setup-path__text" role="status">
        <strong>
          {ht("path.step", { number: step.number, total: steps.length, title: step.title })}
        </strong>{" "}
        {ht(done ? "path.done" : step.status === "waiting" ? "path.waiting" : "path.todo")}
      </p>
      <span className="ce-setup-path__actions">
        {next === null ? null : (
          <Button asChild size="sm" variant={done ? "primary" : "secondary"}>
            <StepAnchor link={next.action.link}>
              {ht(step.status === "todo" ? "path.skip" : "path.next", { title: next.title })}
            </StepAnchor>
          </Button>
        )}
        <Button asChild size="sm" variant="quiet">
          <Link
            to="/"
            onClick={() => {
              setupPathMode.stop();
            }}
          >
            {ht("path.later")}
          </Link>
        </Button>
      </span>
    </section>
  );
}
