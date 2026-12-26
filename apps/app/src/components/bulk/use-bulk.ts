/** Changing every ticked row, a few at a time (CR-237), and what came of it. */
import { isApiError, type ApiError } from "@ce/client";
import { toast } from "@ce/ui";
import { useState } from "react";
import { useRefresh } from "../../lib/refresh.ts";
import type { Selection } from "../../lib/selection.ts";
import { t } from "../../messages/index.ts";
import { genericProblem, problemText } from "../problem/api-problem.tsx";
import type { ProblemArea } from "../problem/problems.ts";

/** Requests at once: quick for a page of rows, and far from the API's limit. */
const AT_ONCE = 4;
/** Rows a problem names before it only counts them. */
const NAMED = 3;

export interface BulkRun<Row> {
  readonly run: (row: Row) => Promise<unknown>;
  /** What is said once it is done, for how many. */
  readonly done: (count: number) => string;
  /** Why a row was refused, where the screen says it better than the general words. */
  readonly why?: (error: ApiError) => string;
}

interface Failure {
  readonly count: number;
  readonly text: string;
}

function namesOf(names: readonly string[]): string {
  const shown = names.slice(0, NAMED).join(", ");
  return names.length <= NAMED
    ? shown
    : t("bulk.failedMore", { names: shown, more: names.length - NAMED });
}

export function useBulk<Row>({
  selection,
  nameOf,
  area,
  refresh,
}: {
  selection: Selection<Row>;
  nameOf: (row: Row) => string;
  area: ProblemArea;
  refresh: readonly string[];
}) {
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [failure, setFailure] = useState<Failure | null>(null);
  const readAgain = useRefresh(...refresh);

  const start = async ({ run, done, why }: BulkRun<Row>, rows: readonly Row[]) => {
    const waiting = [...rows];
    const failed: Row[] = [];
    /** The rows refused, by why. */
    const reasons = new Map<string, string[]>();
    let finished = 0;
    setFailure(null);
    setProgress({ done: 0, total: rows.length });
    const work = async () => {
      for (let row = waiting.shift(); row !== undefined; row = waiting.shift()) {
        try {
          await run(row);
        } catch (error) {
          failed.push(row);
          const reason = !isApiError(error)
            ? genericProblem(null)
            : (why?.(error) ?? problemText(error, area));
          reasons.set(reason, [...(reasons.get(reason) ?? []), nameOf(row)]);
        }
        finished += 1;
        setProgress({ done: finished, total: rows.length });
      }
    };
    await Promise.all(Array.from({ length: AT_ONCE }, work));
    const changed = rows.length - failed.length;
    if (changed > 0) toast(done(changed));
    selection.keep(failed);
    if (failed.length > 0)
      setFailure({
        count: failed.length,
        text: [...reasons]
          .map(([reason, names]) => t("bulk.failedText", { names: namesOf(names), why: reason }))
          .join(" "),
      });
    await readAgain();
    setProgress(null);
  };

  return {
    start,
    progress,
    failure,
    forget: () => {
      setFailure(null);
    },
  };
}
