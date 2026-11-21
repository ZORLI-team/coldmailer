/**
 * What a draft relies on (CR-054 item 4): each claim it makes and where it
 * comes from (the prospect's own message, the offer's facts, a saved
 * source), its next step, and the questions it could not answer. A claim
 * with no source is said to have none, which is why such a draft waits for
 * your input.
 */
import { WhyDisclosure } from "@ce/ui";
import { t } from "../../../messages/index.ts";
import type { Draft, InboxMessage } from "../queries.ts";
import { messageTime } from "./format.ts";

type Details = NonNullable<Draft["details"]>;

function sourceName(id: string, messages: readonly InboxMessage[]): string {
  const message = messages.find((each) => each.id === id);
  if (message !== undefined)
    return message.direction === "outbound"
      ? t("inbox.sources.ourMessage")
      : t("inbox.sources.message", {
          sender: message.from,
          date: message.sentAt === null ? "" : messageTime(message.sentAt),
        });
  if (id.startsWith("ofr_")) return t("inbox.sources.offer");
  return t("inbox.sources.saved");
}

function sourcesOf(
  claim: Details["claims"][number],
  details: Details,
  messages: readonly InboxMessage[],
) {
  const names = claim.sources.map((label) => {
    const id = details.sources[label];
    return id === undefined ? t("inbox.sources.saved") : sourceName(id, messages);
  });
  return names.length === 0 ? t("inbox.sources.none") : names.join(", ");
}

export function DraftSources({
  draft,
  messages,
}: {
  draft: Draft;
  messages: readonly InboxMessage[];
}) {
  const { details } = draft;
  if (details === null) return null;
  return (
    <WhyDisclosure summary={t("inbox.sources.summary")}>
      {details.claims.length === 0 ? (
        <p>{t("inbox.sources.noClaims")}</p>
      ) : (
        <ul className="ce-inbox__claims">
          {details.claims.map((claim) => (
            <li key={claim.text}>
              {t("inbox.sources.claim", {
                text: claim.text,
                source: sourcesOf(claim, details, messages),
              })}
            </li>
          ))}
        </ul>
      )}
      <p>{t("inbox.sources.nextStep", { step: details.nextStep })}</p>
      {details.unanswerable.length === 0 ? null : (
        <>
          <p>{t("inbox.sources.unanswerable")}</p>
          <ul className="ce-inbox__claims">
            {details.unanswerable.map((question) => (
              <li key={question}>{question}</li>
            ))}
          </ul>
        </>
      )}
    </WhyDisclosure>
  );
}
