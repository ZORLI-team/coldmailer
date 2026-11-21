/**
 * Who the first email goes to and what it rests on (Review design, right
 * column): the contact with their address, its check and where it came
 * from, then each claim's numbered Evidence (the marker only around saved
 * words; the check line only for an angle whose every check passed), and
 * the way to the company's full research.
 */
import { Evidence, StatusChip } from "@ce/ui";
import { Link } from "@tanstack/react-router";
import { t } from "../../../messages/index.ts";
import type { ReviewItem } from "../queries.ts";
import { evidenceId } from "./first-email.tsx";
import { addressSourceKey, addressStatusKey } from "./labels.ts";

const TONES = {
  valid: "positive",
  risky: "caution",
  invalid: "critical",
  unchecked: "waiting",
} as const;

function checkedOn(at: number): string {
  return new Date(at).toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

function Contact({ item }: { item: ReviewItem }) {
  const { contact } = item;
  return (
    <div className="ce-review__block">
      <h3 className="ui-label">{t("review.contact.title")}</h3>
      <span className="ui-label">{contact.name ?? t("review.contact.noName")}</span>
      {contact.title === null ? null : <span className="ce-review__muted">{contact.title}</span>}
      {contact.email === null ? (
        <span className="ce-review__muted">{t("review.list.noEmail")}</span>
      ) : (
        <>
          <span className="ce-review__address">
            {contact.email.address}
            <StatusChip tone={TONES[contact.email.status]}>
              {t(addressStatusKey(contact.email.status))}
            </StatusChip>
          </span>
          <span className="ce-review__muted ui-small">
            {t("review.address.found", {
              source: t(addressSourceKey(contact.email.source)),
              date: checkedOn(contact.email.checkedAt),
            })}
          </span>
        </>
      )}
    </div>
  );
}

export function Sources({ item }: { item: ReviewItem }) {
  const checked = item.status === "ready";
  return (
    <div className="ce-review__side">
      <Contact item={item} />
      <div className="ce-review__block">
        <h3 className="ui-label">{t("review.evidence.title")}</h3>
        {item.claims.length === 0 ? (
          <p className="ce-review__muted">{t("review.evidence.none")}</p>
        ) : (
          item.claims.flatMap((claim) =>
            claim.sources.map((source, at) => (
              <Evidence
                key={`${String(claim.number)}-${String(at)}`}
                id={at === 0 ? evidenceId(claim.number) : undefined}
                number={claim.number}
                quote={source.quote}
                source={
                  source.kind === "offer"
                    ? t("review.evidence.offer")
                    : (source.pageTitle ?? source.url ?? t("review.evidence.page"))
                }
                checkLabel={
                  checked && source.kind === "evidence" ? t("review.evidence.check") : undefined
                }
              />
            )),
          )
        )}
      </div>
      <Link to="/companies/$id" params={{ id: item.companyId }} className="ce-review__brief">
        {t("review.brief")}
      </Link>
    </div>
  );
}
