/**
 * The agent's read of the newest reply: its label and one-line summary, or
 * "Needs a look" when it was not sure, and on demand why: the rule, the
 * person who picked it, or the model's confidence against
 * TRIAGE_CONFIDENCE_MIN, with the questions the reply asked.
 */
import { TRIAGE_CONFIDENCE_MIN } from "@ce/core/constants";
import { Notice, WhyDisclosure } from "@ce/ui";
import { t } from "../../../messages/index.ts";
import type { Triage } from "../queries.ts";
import { intentKey, isIntent } from "./labels.ts";

function reason(triage: Triage): string {
  if (triage.source === "rules") return t("inbox.why.rules");
  if (triage.source === "person") return t("inbox.why.person");
  if (triage.confidence === null) return t("inbox.why.model");
  const values = { confidence: triage.confidence.toFixed(2), min: TRIAGE_CONFIDENCE_MIN };
  return triage.confidence >= TRIAGE_CONFIDENCE_MIN
    ? t("inbox.why.confident", values)
    : t("inbox.why.unsure", values);
}

export function TriageSummary({ triage }: { triage: Triage | null }) {
  if (triage === null) return null;
  const { intent } = triage;
  const label = isIntent(intent) ? t(intentKey(intent)) : null;
  const review = triage.status === "needs_review" || label === null;
  // A summary that already opens with its label ("Interested. Asks...") is not given it twice.
  const full = triage.summary ?? t("inbox.triage.noSummary");
  const summary =
    label !== null && full.startsWith(label)
      ? full.slice(label.length).replace(/^[.\s]+/, "")
      : full;
  return (
    <div className="ce-inbox__triage">
      {review ? (
        <Notice tone="caution" title={t("inbox.triage.reviewTitle")}>
          {triage.summary ?? t("inbox.triage.reviewText")} {t("inbox.triage.pick")}
        </Notice>
      ) : (
        <Notice tone="agent" title={t("inbox.triage.labelTitle", { label })}>
          {summary}
        </Notice>
      )}
      <WhyDisclosure
        summary={label === null ? t("inbox.why.summaryUnsure") : t("inbox.why.summary", { label })}
      >
        <p>{reason(triage)}</p>
        {triage.questions.length === 0 ? null : (
          <>
            <p>{t("inbox.why.questions")}</p>
            {triage.questions.map((question) => (
              <p key={question} className="letter-quote">
                {t("inbox.why.quoted", { text: question })}
              </p>
            ))}
          </>
        )}
      </WhyDisclosure>
    </div>
  );
}
