/**
 * "Test all" (T-087): runs every section's test at once and, when they are
 * done, says how many passed, failed or are not set up yet.
 */
import { Button } from "@ce/ui";
import { dt } from "./messages.ts";
import { CHECKS, type Checks } from "../queries.ts";

export function TestAll({ checks }: { checks: Checks }) {
  const states = CHECKS.map((check) => checks.states[check]);
  const running = states.some((state) => state?.running === true);
  const finished = states.every((state) => state !== undefined && !state.running);
  const count = (status: "pass" | "fail" | "off") =>
    states.filter((state) =>
      status === "fail"
        ? state?.error != null || state?.result?.status === "fail"
        : state?.result?.status === status,
    ).length;
  return (
    <div className="ce-deployment__actions">
      <Button
        variant="primary"
        disabled={running}
        onClick={() => {
          void checks.runAll();
        }}
      >
        {running ? dt("testAll.busy") : dt("testAll")}
      </Button>
      {finished ? (
        <span className="ui-small" role="status">
          {dt("testAll.summary", { pass: count("pass"), fail: count("fail"), off: count("off") })}
        </span>
      ) : null}
    </div>
  );
}
