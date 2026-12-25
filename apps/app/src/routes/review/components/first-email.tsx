/**
 * The first email as the prospect would read it (Letter family), each
 * claim followed by its footnote to the Evidence it rests on
 * (design/system: every claim has a footnote).
 */
import { EvidenceRef, Letter } from "@ce/ui";
import type { ReactNode } from "react";
import { rw } from "./messages.ts";
import type { ReviewItem } from "../queries.ts";

type Claim = ReviewItem["claims"][number];

export const evidenceId = (number: number) => `evidence-${String(number)}`;

/** The text with a footnote after the first place each claim's words appear. */
function annotated(text: string, claims: readonly Claim[]): ReactNode[] {
  const marks = claims
    .map((claim) => {
      const at = text.indexOf(claim.text);
      return { end: at < 0 ? -1 : at + claim.text.length, number: claim.number };
    })
    .filter((mark) => mark.end > 0)
    .sort((left, right) => left.end - right.end);
  const nodes: ReactNode[] = [];
  let from = 0;
  for (const mark of marks) {
    nodes.push(text.slice(from, mark.end));
    nodes.push(
      <EvidenceRef
        key={mark.number}
        number={mark.number}
        target={evidenceId(mark.number)}
        label={rw("review.evidence.ref", { number: mark.number })}
      />,
    );
    from = mark.end;
  }
  nodes.push(text.slice(from));
  return nodes;
}

const partsOf = (body: string) =>
  body
    .split(/\n\s*\n/)
    .map((part) => part.trim())
    .filter((part) => part !== "");

/** The later emails (CR-197), each with when it goes out if nobody answers. */
export function FollowUps({
  followUps,
  claims,
}: {
  followUps: ReviewItem["followUps"];
  claims: readonly Claim[];
}) {
  return followUps.map(({ position, delayDays, subject, body }) => (
    <section key={position} aria-label={rw("review.followUp.label", { number: position - 1 })}>
      <p className="ce-review__muted ui-small">
        {rw(delayDays === 1 ? "review.followUp.afterOne" : "review.followUp.after", {
          number: position - 1,
          days: delayDays,
        })}
      </p>
      <Letter subject={subject === null ? undefined : rw("review.email.subject", { subject })}>
        {partsOf(body).map((part, at) => (
          <p key={at}>{annotated(part, claims)}</p>
        ))}
      </Letter>
    </section>
  ));
}

export function FirstEmail({
  email,
  claims,
}: {
  email: NonNullable<ReviewItem["email"]>;
  claims: readonly Claim[];
}) {
  const parts = partsOf(email.body);
  return (
    <Letter subject={rw("review.email.subject", { subject: email.subject })}>
      {parts.map((part, at) => (
        <p key={at}>{annotated(part, claims)}</p>
      ))}
    </Letter>
  );
}
