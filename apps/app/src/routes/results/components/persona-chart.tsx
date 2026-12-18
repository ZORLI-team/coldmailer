/**
 * Reply rate by persona (design/screens/Results.dc.html): two bars per
 * persona, replied in `viz-medium` and positive in `viz-strong`, scaled to
 * the highest reply rate and labelled directly (no colour-only legend).
 * Rates are of the people contacted, not the emails sent (CR-139).
 * Each label opens the threads it counts (AC-F043-3).
 */
import { rsw } from "./messages.ts";
import type { Period, ResultGroup } from "../queries.ts";
import { ratioOf, shareOf } from "./format.ts";
import { ThreadLink } from "./thread-link.tsx";

function Bar({ ratio, top, tone }: { ratio: number; top: number; tone: "medium" | "strong" }) {
  const width = top === 0 ? 0 : Math.max((ratio / top) * 100, ratio > 0 ? 1 : 0);
  return (
    <span className="ce-results__track" aria-hidden="true">
      <span className={`ce-results__bar ce-results__bar--${tone}`} style={{ width: `${width}%` }} />
    </span>
  );
}

export function PersonaChart({ groups, period }: { groups: ResultGroup[]; period: Period }) {
  const top = Math.max(0, ...groups.map((group) => ratioOf(group.replied, group.contacted)));
  return (
    <ul className="ce-results__chart" aria-label={rsw("results.persona.chart")}>
      {groups.map((group) => {
        const target = { dimension: "persona" as const, key: group.key, label: group.label };
        const replied = shareOf(group.replied, group.contacted);
        const positive = shareOf(group.positive, group.contacted);
        return (
          <li key={group.key} className="ce-results__chart-row">
            <span className="ce-results__chart-name ui-label">{group.label}</span>
            <span className="ce-results__chart-bars">
              <span className="ce-results__chart-line">
                <Bar ratio={ratioOf(group.replied, group.contacted)} top={top} tone="medium" />
                <ThreadLink
                  period={period}
                  target={target}
                  measure="replied"
                  label={rsw("results.persona.openReplied", { name: group.label, share: replied })}
                >
                  {rsw("results.persona.replied", { share: replied })}
                </ThreadLink>
              </span>
              <span className="ce-results__chart-line">
                <Bar ratio={ratioOf(group.positive, group.contacted)} top={top} tone="strong" />
                <ThreadLink
                  period={period}
                  target={target}
                  measure="positive"
                  label={rsw("results.persona.openPositive", {
                    name: group.label,
                    share: positive,
                  })}
                >
                  <strong>{rsw("results.persona.positive", { share: positive })}</strong>
                </ThreadLink>
              </span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}
