/**
 * Who the first email goes to and what it rests on (Review design, right
 * column): the contact with their address, its check and where it came
 * from, then each claim's numbered Evidence (the marker only around saved
 * words; the check line only for an angle whose every check passed), and
 * the way to the company's full research.
 */
import { Evidence, StatusChip } from "@ce/ui";
import { Link } from "@tanstack/react-router";
import { APP_ROUTES } from "@ce/core/app-routes";
import { ConfirmAddress } from "./confirm-address.tsx";
import { rw } from "./messages.ts";
import type { ReviewItem } from "../queries.ts";
import { evidenceId } from "./first-email.tsx";
import { addressSourceKey, addressStatusKey, mailboxUncheckedKey } from "./labels.ts";
import { formatDay } from "../../../lib/format.ts";

const TONES = {
  valid: "positive",
  risky: "caution",
  invalid: "critical",
  unchecked: "waiting",
} as const;

function AddressChip({ email }: { email: NonNullable<ReviewItem["contact"]["email"]> }) {
  const unchecked = mailboxUncheckedKey(email.status, email.reason);
  return (
    <StatusChip tone={unchecked === null ? TONES[email.status] : TONES.unchecked}>
      {rw(unchecked ?? addressStatusKey(email.status))}
    </StatusChip>
  );
}

function Contact({ item }: { item: ReviewItem }) {
  const { contact } = item;
  return (
    <div className="ce-review__block">
      <h3 className="ui-label">{rw("review.contact.title")}</h3>
      <span className="ui-label">{contact.name ?? rw("review.contact.noName")}</span>
      {contact.title === null ? null : <span className="ce-review__muted">{contact.title}</span>}
      {contact.email === null ? (
        <>
          <StatusChip tone="waiting">{rw("review.list.addressNeeded")}</StatusChip>
          <Link
            to={APP_ROUTES.company}
            params={{ id: item.companyId }}
            className="ce-review__muted"
          >
            {rw("review.address.add")}
          </Link>
        </>
      ) : (
        <>
          <span className="ce-review__address">
            {contact.email.address}
            <AddressChip email={contact.email} />
          </span>
          <span className="ce-review__muted ui-small">
            {rw("review.address.found", {
              source:
                contact.email.foundWith === null
                  ? rw(addressSourceKey(contact.email.source))
                  : rw("review.address.foundWith", { tool: contact.email.foundWith }),
              date: formatDay(contact.email.checkedAt),
            })}
          </span>
          {contact.email.source === "agent" ? (
            <ConfirmAddress contactId={item.contactId} address={contact.email.address} />
          ) : null}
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
        <h3 className="ui-label">{rw("review.evidence.title")}</h3>
        {item.claims.length === 0 ? (
          <p className="ce-review__muted">{rw("review.evidence.none")}</p>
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
                    ? rw("review.evidence.offer")
                    : (source.pageTitle ?? source.url ?? rw("review.evidence.page"))
                }
                checkLabel={
                  checked && source.kind === "evidence" ? rw("review.evidence.check") : undefined
                }
              />
            )),
          )
        )}
      </div>
      <Link to={APP_ROUTES.company} params={{ id: item.companyId }} className="ce-review__brief">
        {rw("review.brief")}
      </Link>
    </div>
  );
}
