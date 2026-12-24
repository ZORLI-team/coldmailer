/**
 * Checking the companies researched before a signal existed, or before what
 * it looks for changed (CR-180), on the copies of their pages still kept:
 * the API looks at a few companies a call, so this asks until none is left
 * or the person closes it.
 */
import { Button } from "@ce/ui";
import { useEffect, useRef, useState } from "react";
import { ApiProblem } from "../../../../components/problem/api-problem.tsx";
import type { OwnSignalChanges } from "../../../../components/site-signals/own-queries.ts";
import { pew } from "../messages.ts";

const NONE = { checked: 0, found: 0, notKept: 0 };

export function CheckStored({ id, check }: { id: string; check: OwnSignalChanges["check"] }) {
  const [state, setState] = useState<"idle" | "running" | "done">("idle");
  const [sum, setSum] = useState(NONE);
  const open = useRef(true);
  useEffect(() => {
    open.current = true;
    return () => {
      open.current = false;
    };
  }, []);

  const run = async () => {
    setState("running");
    let total = NONE;
    let before: string | null = null;
    setSum(total);
    try {
      do {
        const answer: Awaited<ReturnType<typeof check.mutateAsync>> = await check.mutateAsync({
          path: { signalId: id },
          body: before === null ? {} : { before },
        });
        total = {
          checked: total.checked + answer.checked,
          found: total.found + answer.found,
          notKept: total.notKept + answer.notKept,
        };
        setSum(total);
        before = answer.next;
      } while (before !== null && open.current);
      setState("done");
    } catch {
      // The mutation holds the error, shown below; pressing again goes on with the rest.
      setState("idle");
    }
  };

  return (
    <div className="ce-persona__try">
      <p className="ui-small ce-persona__muted">{pew("personas.ownSignals.checkText")}</p>
      <div>
        <Button
          type="button"
          busy={state === "running"}
          disabled={state === "running"}
          onClick={() => {
            void run();
          }}
        >
          {pew("personas.ownSignals.check")}
        </Button>
      </div>
      {check.isError ? <ApiProblem area="siteSignals" error={check.error} /> : null}
      <div role="status">
        {state === "idle" ? null : (
          <p className="ui-body">
            {pew(
              state === "done" ? "personas.ownSignals.checked" : "personas.ownSignals.checking",
              {
                checked: sum.checked,
                found: sum.found,
              },
            )}{" "}
            {sum.notKept === 0
              ? null
              : pew("personas.ownSignals.notKept", { companies: sum.notKept })}
          </p>
        )}
      </div>
    </div>
  );
}
