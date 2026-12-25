/**
 * The agent's read of the newest reply: its label and one-line summary, or
 * that an agent reads it next, or "Needs a look" when it was not sure, and on demand why: the rule, the
 * person (or their agent) who picked it, or the model's confidence against
 * TRIAGE_CONFIDENCE_MIN, with the questions the reply asked.
 */
import { TRIAGE_CONFIDENCE_MIN } from "@ce/core/constants";
import { Notice, WhyDisclosure } from "@ce/ui";
import { iw } from "./messages.ts";
import type { Triage } from "../queries.ts";
import { intentKey, isIntent } from "./labels.ts";

function reason(triage: Triage): string {
  if (triage.source === "rules") return iw("inbox.why.rules");
  if (triage.source === "person") return iw("inbox.why.person");
  if (triage.source === "agent") return iw("inbox.why.agent");
  if (triage.confidence === null) return iw("inbox.why.model");
  const values = { confidence: triage.confidence.toFixed(2), min: TRIAGE_CONFIDENCE_MIN };
  return triage.confidence >= TRIAGE_CONFIDENCE_MIN
    ? iw("inbox.why.confident", values)
    : iw("inbox.why.unsure", values);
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
