/**
 * The agent's read of the newest reply: its label and one-line summary, or
 * whose turn it is to say what it means (an agent's, or a person's when
 * agents do not read replies), and on demand why: the rule, or the person or
 * agent who picked it, with the questions the reply asked.
 */
import { Notice, WhyDisclosure } from "@ce/ui";
import { iw } from "./messages.ts";
import type { Triage } from "../queries.ts";
import { intentKey, isIntent } from "./labels.ts";

function reason(triage: Triage): string {
  if (triage.source === "rules") return iw("inbox.why.rules");
  if (triage.source === "person") return iw("inbox.why.person");
  if (triage.source === "agent") return iw("inbox.why.agent");
  return iw(triage.source === "model" ? "inbox.why.model" : "inbox.why.nobody");
}

export function TriageSummary({ triage }: { triage: Triage | null }) {
  if (triage === null) return null;
  // Nobody has read it yet, so it is not a reply an agent was unsure about (CR-186).
  if (triage.status === "needs_review" && triage.reviewReason === "agent")
    return (
      <div className="ce-inbox__triage">
        <Notice tone="agent" title={iw("inbox.triage.waitingTitle")}>
          {iw("inbox.triage.waitingText")}
        </Notice>
      </div>
    );
  if (triage.status === "needs_review" && triage.reviewReason === "person")
    return (
      <div className="ce-inbox__triage">
        <Notice tone="caution" title={iw("inbox.triage.personTitle")}>
          {iw("inbox.triage.personText")}
        </Notice>
      </div>
    );
  const { intent } = triage;
  const label = isIntent(intent) ? iw(intentKey(intent)) : null;
  const review = triage.status === "needs_review" || label === null;
  // A summary that already opens with its label ("Interested. Asks...") is not given it twice.
  const full = triage.summary ?? iw("inbox.triage.noSummary");
  const summary =
    label !== null && full.startsWith(label)
      ? full.slice(label.length).replace(/^[.\s]+/, "")
      : full;
  return (
    <div className="ce-inbox__triage">
      {review ? (
        <Notice tone="caution" title={iw("inbox.triage.reviewTitle")}>
          {triage.summary ?? iw("inbox.triage.reviewText")} {iw("inbox.triage.pick")}
        </Notice>
      ) : (
        <Notice tone="agent" title={iw("inbox.triage.labelTitle", { label })}>
          {summary}
        </Notice>
      )}
      <WhyDisclosure
        summary={
          label === null ? iw("inbox.why.summaryUnsure") : iw("inbox.why.summary", { label })
        }
      >
        <p>{reason(triage)}</p>
        {triage.questions.length === 0 ? null : (
          <>
            <p>{iw("inbox.why.questions")}</p>
            {triage.questions.map((question) => (
              <p key={question} className="letter-quote">
                {iw("inbox.why.quoted", { text: question })}
              </p>
            ))}
          </>
        )}
      </WhyDisclosure>
    </div>
  );
}
