/** From first email to meeting (CR-206): how many people came how far, each step's share of those contacted. */
import { BarList, type ChartTone } from "@ce/ui/views";
import type { Period, Results } from "../queries.ts";
import { countOf, shareOf } from "./format.ts";
import { rsw } from "./messages.ts";
import { ThreadLink } from "./thread-link.tsx";

const STEPS: readonly { measure: "replied" | "positive" | "meetings"; tone: ChartTone }[] = [
  { measure: "replied", tone: "medium" },
  { measure: "positive", tone: "strong" },
  { measure: "meetings", tone: "positive" },
];

export function Funnel({ totals, period }: { totals: Results["totals"]; period: Period }) {
  const { contacted } = totals;
  const target = {
    dimension: "total" as const,
    key: "all",
    label: rsw("results.threads.everything"),
  };
  return (
    <BarList
      label={rsw("results.funnel.label")}
      items={[
        {
          key: "contacted",
          name: rsw("results.funnel.contacted"),
          value: contacted,
          text: countOf(contacted),
          tone: "muted",
        },
        ...STEPS.map(({ measure, tone }) => {
          const value = rsw("results.funnel.value", {
            count: countOf(totals[measure]),
            share: shareOf(totals[measure], contacted),
          });
          const name = rsw(`results.funnel.${measure}`);
          return {
            key: measure,
            name,
            value: totals[measure],
            tone,
            text: (
              <ThreadLink
                period={period}
                target={target}
                measure={measure}
                label={rsw("results.summary.open", { count: value, what: name.toLowerCase() })}
              >
                {value}
              </ThreadLink>
            ),
          };
        }),
      ]}
    />
  );
}
