/**
 * A draft's earlier versions (CR-145, audit finding R7; F-012): each one the
 * agent wrote, a rewrite with the instruction asked, and the
 * checks a version did not pass. Newest first, a page at a time, read only
 * once opened. Before this it was reachable only over the API and MCP
 * (`GET /v1/drafts/{id}/versions`).
 */
import { Loading, WhyDisclosure } from "@ce/ui";
import { useState } from "react";
import { useAges } from "../../../lib/ages.ts";
import { NextPageButton } from "../../../components/next-page-button.tsx";
import { ApiProblem } from "../../../components/problem/api-problem.tsx";
import { useDraftVersions } from "../queries.ts";
import { checkKey } from "./labels.ts";
import { LetterText } from "./letter-text.tsx";
import { iw } from "./messages.ts";

export function DraftVersions({ draftId }: { draftId: string }) {
  const { moment } = useAges();
  const [open, setOpen] = useState(false);
  const versions = useDraftVersions(draftId, open);
  let body;
  if (!open) body = null;
  else if (versions.isPending) body = <Loading shape="row" label={iw("inbox.versions.loading")} />;
  else if (versions.data === undefined) body = <ApiProblem area="inbox" error={versions.error} />;
  else if (versions.items.length <= 1) body = <p>{iw("inbox.versions.none")}</p>;
  else {
    body = (
      <>
        <ol className="ce-inbox__claims">
          {versions.items.map((version) => (
            <li key={`${String(version.version)}-${String(version.attempt)}`}>
              <p className="ui-label">
                {iw("inbox.versions.heading", {
                  version: version.version,
                  at: moment(version.createdAt),
                })}
              </p>
              <p className="ui-small">
                {version.instruction === null
                  ? iw("inbox.versions.writer", { writer: version.model })
                  : iw("inbox.versions.rewrite", {
                      writer: version.model,
                      instruction: version.instruction,
                    })}
              </p>
              {version.status === "failed" ? (
                <p className="ui-small">
                  {iw("inbox.versions.failed", {
                    checks: version.failedChecks.map((check) => iw(checkKey(check))).join(" "),
                  })}
                </p>
              ) : null}
              <LetterText text={version.body} />
            </li>
          ))}
        </ol>
        <NextPageButton pages={versions} area="inbox" auto={false}>
          {iw("inbox.versions.more")}
        </NextPageButton>
      </>
    );
  }
  return (
    <WhyDisclosure
      summary={iw("inbox.versions.summary")}
      onToggle={(event) => {
        setOpen(event.currentTarget.open);
      }}
    >
      {body}
    </WhyDisclosure>
  );
}
