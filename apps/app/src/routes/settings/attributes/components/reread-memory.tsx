/**
 * Re-read old account memory (CR-131), for Owners and Admins on Settings →
 * Attributes: what was recorded before today's rules is read again. Price
 * locks kept as promises become locked-price terms, colleagues named who
 * are on your team are dropped, and promises without a figure in old sent
 * mail wait on each company as suggestions. One click reads all of it,
 * page by page, then says what changed, kind by kind. Safe to run again.
 */
import { useRereadAccountMemory, type Schemas } from "@ce/client";
import { Button } from "@ce/ui";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ApiProblem, type ProblemError } from "../../../../components/problem/api-problem.tsx";
import { aaw } from "./messages.ts";

type Reread = Schemas.AccountMemoryReread;
type Totals = Omit<Reread, "next">;

const ZERO: Totals = {
  priceLocks: 0,
  introductionsDropped: 0,
  suggested: 0,
  messagesRead: 0,
  teamRead: true,
};

function add(totals: Totals, page: Reread): Totals {
  return {
    priceLocks: totals.priceLocks + page.priceLocks,
    introductionsDropped: totals.introductionsDropped + page.introductionsDropped,
    suggested: totals.suggested + page.suggested,
    messagesRead: totals.messagesRead + page.messagesRead,
    teamRead: totals.teamRead && page.teamRead,
  };
}

/** What changed, in words. */
export function rereadSummary(totals: Totals): string {
  const changed = totals.priceLocks + totals.introductionsDropped + totals.suggested;
  const parts = [
    changed === 0
      ? aaw("attributes.reread.nothing", { messages: totals.messagesRead })
      : aaw("attributes.reread.done", {
          locks: totals.priceLocks,
          dropped: totals.introductionsDropped,
          suggested: totals.suggested,
          messages: totals.messagesRead,
        }),
    totals.teamRead ? null : aaw("attributes.reread.noTeam"),
  ];
  return parts.filter((part) => part !== null).join(" ");
}

export function RereadMemory() {
  const reread = useRereadAccountMemory();
  const queryClient = useQueryClient();
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<Totals | null>(null);
  const [failed, setFailed] = useState<ProblemError | null>(null);

  const run = async () => {
    setRunning(true);
    setFailed(null);
    setResult(null);
    let totals = ZERO;
    let after: string | undefined;
    try {
      do {
        const page = await reread.mutateAsync({ body: after === undefined ? {} : { after } });
        totals = add(totals, page);
        after = page.next ?? undefined;
      } while (after !== undefined);
      setResult(totals);
      await queryClient.invalidateQueries({ queryKey: ["getAccount"] });
    } catch (error) {
      setFailed(error as ProblemError);
    } finally {
      setRunning(false);
    }
  };

  return (
    <section className="ce-app-settings ce-attributes-settings__you" aria-labelledby="reread-title">
      <h2 id="reread-title" className="ui-heading">
        {aaw("attributes.reread.title")}
      </h2>
      <p className="ui-small">{aaw("attributes.reread.text")}</p>
      <div className="ce-attributes-settings__reread">
        <Button
          busy={running}
          disabled={running}
          onClick={() => {
            void run();
          }}
        >
          {aaw(running ? "attributes.reread.running" : "attributes.reread.action")}
        </Button>
      </div>
      <p className="ui-small" role="status">
        {result === null ? null : rereadSummary(result)}
      </p>
      <ApiProblem area="companies" title={aaw("attributes.reread.failed")} error={failed} />
    </section>
  );
}
