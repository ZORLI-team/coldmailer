/**
 * A company's site signals (CR-141): the facts its own pages showed in its
 * latest research, each with the code it was found in and the page, and
 * the ones looked for and not seen, over how many pages. An absence is a
 * guess (a widget can load late, or sit on a page research did not read),
 * so it targets companies and is never claimed in an email.
 */
import { Evidence, StatusChip, TextLink } from "@ce/ui";
import { formatDate } from "../../../lib/format.ts";
import { t } from "../../../messages/index.ts";
import { cow } from "./messages.ts";
import type { OwnSignalSeen, SiteSignal } from "../queries.ts";

/** The labels of the signals a list row shows: present ones only. */
export function SignalChips({ labels }: { labels: readonly string[] }) {
  if (labels.length === 0) return <>{cow("companies.signals.none")}</>;
  return (
    <span className="ce-companies__chips">
      {labels.map((label, at) => (
        <StatusChip key={`${String(at)}:${label}`}>{label}</StatusChip>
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
                    <TextLink href={each.sourceUrl} external externalHint={t("link.newTab")}>
                      {each.pageTitle ?? each.sourceUrl}
                    </TextLink>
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

/** The workspace's own signals here (CR-180): found with the words that matched, not found, or not checked. */
export function OwnSignalsSeen({ signals }: { signals: readonly OwnSignalSeen[] }) {
  if (signals.length === 0) return null;
  const names = (status: OwnSignalSeen["status"]) =>
    signals
      .filter((each) => each.status === status)
      .map((each) => each.name)
      .join(", ");
  const [absent, unchecked] = [names("not_found"), names("not_checked")];
  return (
    <div className="ce-companies__site-signals">
      <h3 className="ui-label">{cow("companies.ownSignals.title")}</h3>
      {signals
        .filter((each) => each.status === "found")
        .map((each, at) => (
          <div key={each.id} className="ce-companies__site-signal">
            <span className="ui-label">{each.name}</span>
            <Evidence
              number={at + 1}
              quote={each.quote ?? ""}
              source={
                <>
                  {each.sourceUrl === null ? null : (
                    <TextLink href={each.sourceUrl} external externalHint={t("link.newTab")}>
                      {each.pageTitle ?? each.sourceUrl}
                    </TextLink>
                  )}{" "}
                  {cow("companies.ownSignals.seen", { date: formatDate(each.observedAt ?? 0) })}
                </>
              }
            />
          </div>
        ))}
      {absent === "" ? null : (
        <p className="ce-companies__secondary ui-small">
          {cow("companies.ownSignals.notFound", { names: absent })}
        </p>
      )}
      {unchecked === "" ? null : (
        <p className="ce-companies__secondary ui-small">
          {cow("companies.ownSignals.notChecked", { names: unchecked })}
        </p>
      )}
    </div>
  );
}
