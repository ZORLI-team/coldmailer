/**
 * The difference between the reply the agent drafted and the one approved
 * (AC-F030-3): words added and removed, as stored with the approval.
 */
import { WhyDisclosure } from "@ce/ui";
import { t } from "../../../messages/index.ts";
import type { Draft } from "../queries.ts";

type Approval = NonNullable<Draft["approval"]>;

export function DraftDiff({ approval }: { approval: Approval }) {
  if (!approval.edited)
    return <p className="ui-small ce-inbox__muted">{t("inbox.diff.unchanged")}</p>;
  return (
    <WhyDisclosure summary={t("inbox.diff.summary")}>
      <p className="letter-quote ce-inbox__diff">
        {approval.diff.map((part, at) => {
          if (part.op === "added")
            return (
              <ins key={at}>
                <span className="sr-only">{t("inbox.diff.added")}</span>
                {part.text}
              </ins>
            );
          if (part.op === "removed")
            return (
              <del key={at}>
                <span className="sr-only">{t("inbox.diff.removed")}</span>
                {part.text}
              </del>
            );
          return <span key={at}>{part.text}</span>;
        })}
      </p>
    </WhyDisclosure>
  );
}
