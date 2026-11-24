/**
 * The difference between the reply the agent drafted and the one approved
 * (AC-F030-3): words added and removed, as stored with the approval.
 */
import { WhyDisclosure } from "@ce/ui";
import { iw } from "./messages.ts";
import type { Draft } from "../queries.ts";

type Approval = NonNullable<Draft["approval"]>;

export function DraftDiff({ approval }: { approval: Approval }) {
  if (!approval.edited)
    return <p className="ui-small ce-inbox__muted">{iw("inbox.diff.unchanged")}</p>;
  return (
    <WhyDisclosure summary={iw("inbox.diff.summary")}>
      <p className="letter-quote ce-inbox__diff">
        {approval.diff.map((part, at) => {
          if (part.op === "added")
            return (
              <ins key={at}>
                <span className="sr-only">{iw("inbox.diff.added")}</span>
                {part.text}
              </ins>
            );
          if (part.op === "removed")
            return (
              <del key={at}>
                <span className="sr-only">{iw("inbox.diff.removed")}</span>
                {part.text}
              </del>
            );
          return <span key={at}>{part.text}</span>;
        })}
      </p>
    </WhyDisclosure>
  );
}
