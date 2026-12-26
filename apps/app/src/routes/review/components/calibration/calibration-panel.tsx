/**
 * Calibration on the persona screen (AC-F041-2; design/screens/Persona.dc.html,
 * "Check 10 sample companies"): research CALIBRATION_SAMPLE_SIZE of the
 * workspace's companies for the persona, mark each a fit or not, and act on
 * the changes the marks (and review rejections) suggest. A sample checked
 * for an earlier version of the persona says so (CR-123, FLOW-5).
 */
import { CALIBRATION_SAMPLE_SIZE } from "@ce/core/constants";
import { Button, Loading, Notice } from "@ce/ui";
import { fillMessage } from "../../../../messages/fill.ts";
import { useArriveAt } from "../../../../lib/arrive-at.ts";
import { OFFERS_UPDATE } from "@ce/core/permissions";
import { useHolds } from "../../../../lib/access.ts";
import { rw } from "../messages.ts";
import { useCalibration, useCalibrationChanges } from "../../queries.ts";
import { ApiProblem } from "../../../../components/problem/api-problem.tsx";
import { Proposals } from "./proposals.tsx";
import stale from "./stale.json";
import { SampleTable } from "./sample-table.tsx";
import "../../../../styles/screens/calibration.css";

export function CalibrationPanel({
  personaId,
  unsaved = false,
}: {
  personaId: string;
  /** The persona is being edited: applying a suggestion would save around those edits. */
  unsaved?: boolean;
}) {
  const calibration = useCalibration(personaId);
  const changes = useCalibrationChanges();
  useArriveAt("calibration", !calibration.isPending);
  const mayChange = useHolds(OFFERS_UPDATE) !== false;
  const start = () => {
    changes.start.mutate({ path: { id: personaId } });
  };
  let body;
  if (calibration.isPending) body = <Loading shape="row" label={rw("calibration.loading")} />;
  else if (calibration.isLoadingError)
    body = <ApiProblem area="review" error={calibration.error} />;
  else {
    const sample = calibration.data.calibration;
    const current = calibration.data.personaVersion;
    body = (
      <>
        {sample !== null && sample.personaVersion < current ? (
          <Notice
            tone="caution"
            title={fillMessage(stale.title, { version: sample.personaVersion })}
          >
            {fillMessage(stale.text, { current })}
          </Notice>
        ) : null}
        {sample === null ? (
          <p className="ce-calibration__muted">
            {rw("calibration.text", { size: CALIBRATION_SAMPLE_SIZE })}
          </p>
        ) : (
          <SampleTable
            personaId={personaId}
            sample={sample.sample}
            mark={changes.mark}
            mayMark={mayChange}
          />
        )}
        <div className="ce-calibration__start" hidden={!mayChange}>
          <Button
            variant={sample === null ? "primary" : "secondary"}
            busy={changes.start.isPending}
            disabled={changes.start.isPending}
            onClick={start}
          >
            {sample === null
              ? rw("calibration.start", { size: CALIBRATION_SAMPLE_SIZE })
              : rw("calibration.again")}
          </Button>
          <span className="ce-calibration__muted ui-small">{rw("calibration.cost")}</span>
        </div>
        <ApiProblem area="review" error={changes.start.error ?? changes.mark.error} />
        <Proposals
          personaId={personaId}
          proposals={calibration.data.proposals}
          changes={changes}
          mayChange={mayChange}
          unsaved={unsaved}
        />
      </>
    );
  }
  const sample = calibration.data?.calibration;
  return (
    <section id="calibration" className="ce-calibration" aria-labelledby="calibration-title">
      <div className="ce-calibration__head">
        <h2 id="calibration-title" className="ui-title">
          {rw("calibration.title", { size: sample?.sample.length ?? CALIBRATION_SAMPLE_SIZE })}
        </h2>
        {sample === undefined || sample === null ? null : (
          <span className="ce-calibration__muted">
            {rw("calibration.rated", { rated: sample.rated, size: sample.sample.length })}
          </span>
        )}
      </div>
      {body}
    </section>
  );
}
