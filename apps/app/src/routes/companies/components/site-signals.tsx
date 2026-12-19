/**
 * A company's site signals (CR-141): the facts its own pages showed in its
 * latest research, each with the code it was found in and the page, and
 * the ones looked for and not seen, over how many pages. An absence is a
 * guess (a widget can load late, or sit on a page research did not read),
 * so it targets companies and is never claimed in an email.
 */
import { Evidence, StatusChip, TextLink } from "@ce/ui";
import { formatDate } from "../../../lib/format.ts";
import { cow } from "./messages.ts";
import type { SiteSignal } from "../queries.ts";

/** The labels of the signals a list row shows: present ones only. */
export function SignalChips({ labels }: { labels: readonly string[] }) {
  if (labels.length === 0) return <>{cow("companies.signals.none")}</>;
  return (
    <span className="ce-companies__chips">
      {labels.map((label) => (
        <StatusChip key={label}>{label}</StatusChip>
      ))}
    </span>
  );
}

export function SiteSignals({ signals }: { signals: readonly SiteSignal[] }) {
  if (signals.length === 0) return <p className="ui-body">{cow("companies.signals.notRead")}</p>;
  const present = signals.filter((each) => each.present);
  const absent = signals.filter((each) => !each.present);
  const pages = signals[0]?.pagesChecked ?? 0;
  return (
    <div className="ce-companies__site-signals">
      {present.length === 0 ? (
        <p className="ui-body">{cow("companies.signals.noneSeen", { pages })}</p>
      ) : (
        present.map((each, at) => (
          <div key={each.code} className="ce-companies__site-signal">
            <span className="ui-label">{each.label}</span>
            <Evidence
              number={at + 1}
              quote={each.quote ?? ""}
              source={
                <>
                  {each.sourceUrl === null ? null : (
                    <TextLink href={each.sourceUrl}>{each.pageTitle ?? each.sourceUrl}</TextLink>
                  )}{" "}
                  {cow("companies.signals.inCode", { date: formatDate(each.observedAt) })}
                </>
              }
            />
          </div>
        ))
      )}
      {absent.length === 0 ? null : (
        <p className="ce-companies__secondary ui-small">
          {cow("companies.signals.absent", {
            pages,
            labels: absent.map((each) => each.label).join(", "),
          })}
        </p>
      )}
    </div>
  );
}
