/**
 * Tracking per step of a sequence (CR-145, audit finding R1; F-046): each
 * step's own open and click control over its campaign's, for the sequence's
 * current version. It was reachable only over the API and MCP
 * (`PUT /v1/tracking/controls/sequences/{id}/steps/{position}`). Each step
 * folds away, so the rules beside the steps stay short.
 */
import { Loading, TextLink, WhyDisclosure } from "@ce/ui";
import { Link } from "@tanstack/react-router";
import { APP_ROUTES } from "@ce/core/app-routes";
import { CAMPAIGNS_LAUNCH } from "@ce/core/permissions";
import { useHolds } from "../../lib/access.ts";
import { ApiProblem } from "../problem/api-problem.tsx";
import { tw } from "./messages.ts";
import { useTrackingChanges, useTrackingControls } from "./queries.ts";
import { TrackingForm } from "./tracking-form.tsx";

export interface StepTrackingProps {
  sequenceId: string;
  version: number;
  steps: number;
}

export function StepTracking({ sequenceId, version, steps }: StepTrackingProps) {
  const controls = useTrackingControls();
  const changes = useTrackingChanges();
  const mayChange = useHolds(CAMPAIGNS_LAUNCH) !== false;
  let body;
  if (controls.isPending) body = <Loading shape="row" label={tw("tracking.loading")} />;
  else if (controls.isLoadingError) body = <ApiProblem area="sequences" error={controls.error} />;
  else {
    const all = controls.data.controls;
    body = Array.from({ length: steps }, (_, index) => {
      const position = index + 1;
      const control =
        all.find(
          (each) =>
            each.target === "step" &&
            each.sequenceId === sequenceId &&
            each.position === position &&
            each.version === version,
        ) ?? null;
      // The steps share one request: only the step saved shows it (CR-226).
      const mine = changes.step.variables?.path.position === position;
      return (
        <WhyDisclosure key={position} summary={tw("tracking.steps.step", { position })}>
          <TrackingForm
            key={control?.updatedAt ?? 0}
            control={control}
            editable={mayChange}
            saving={mine && changes.step.isPending}
            error={mine ? changes.step.error : null}
            onSave={(change, done) => {
              changes.step.mutate(
                { path: { sequenceId, position }, body: change },
                { onSuccess: done },
              );
            }}
          />
        </WhyDisclosure>
      );
    });
  }
  return (
    <div className="ce-sequence__rule">
      <span className="ce-step__title">{tw("tracking.steps.heading")}</span>
      <p className="ui-small">{tw("tracking.steps.why")}</p>
      <TextLink asChild>
        <Link to={APP_ROUTES.trackingDomains}>{tw("tracking.settingsLink")}</Link>
      </TextLink>
      {body}
    </div>
  );
}
