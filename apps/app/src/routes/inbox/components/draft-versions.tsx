/**
 * A draft's earlier versions (CR-145, audit finding R7; F-012): each one the
 * model wrote, with its model, a rewrite with the instruction asked, and the
 * checks a version did not pass. Newest first, a page at a time, read only
 * once opened. Before this it was reachable only over the API and MCP
 * (`GET /v1/drafts/{id}/versions`).
 */
import { Button, Loading, WhyDisclosure } from "@ce/ui";
import { useState } from "react";
import { ApiProblem } from "../../../components/problem/api-problem.tsx";
import { formatMoment } from "../../../lib/format.ts";
import { useDraftVersions } from "../queries.ts";
import { LetterText } from "./letter-text.tsx";
import { iw } from "./messages.ts";

export function DraftVersions({ draftId }: { draftId: string }) {
  const [open, setOpen] = useState(false);
  const [before, setBefore] = useState<number | undefined>(undefined);
  const versions = useDraftVersions(draftId, before, open);
  let body;
  if (!open) body = null;
  else if (versions.isPending) body = <Loading shape="row" label={iw("inbox.versions.loading")} />;
  else if (versions.isError) body = <ApiProblem area="inbox" error={versions.error} />;
  else if (versions.data.items.length <= 1 && before === undefined)
    body = <p>{iw("inbox.versions.none")}</p>;
  else {
    const next = versions.data.next;
    body = (
      <>
        <ol className="ce-inbox__claims">
          {versions.data.items.map((version) => (
            <li key={`${String(version.version)}-${String(version.attempt)}`}>
              <p className="ui-label">
                {iw("inbox.versions.heading", {
                  version: version.version,
                  at: formatMoment(version.createdAt),
                })}
              </p>
              <p className="ui-small">
                {version.instruction === null
                  ? iw("inbox.versions.model", { model: version.model })
                  : iw("inbox.versions.rewrite", {
                      model: version.model,
                      instruction: version.instruction,
                    })}
              </p>
              {version.status === "failed" ? (
                <p className="ui-small">
                  {iw("inbox.versions.failed", { checks: version.failedChecks.join(", ") })}
                </p>
              ) : null}
              <LetterText text={version.body} />
            </li>
          ))}
        </ol>
        {next === null ? null : (
          <Button
            size="sm"
            onClick={() => {
              setBefore(next);
            }}
          >
            {iw("inbox.versions.more")}
          </Button>
        )}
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
