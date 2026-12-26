/**
 * The persona changes the marks and review rejections suggest (AC-F041-2):
 * each says what it changes and how many marks back it; Apply saves the
 * persona's next version with it, Dismiss keeps it from being suggested again.
 */
import { Button, toast } from "@ce/ui";
import { rw } from "../messages.ts";
import type { CalibrationChanges, Proposal } from "../../queries.ts";
import { proposalKey } from "../labels.ts";
import { ApiProblem } from "../../../../components/problem/api-problem.tsx";

export function Proposals({
  personaId,
  proposals,
  changes,
  mayChange,
  unsaved,
}: {
  personaId: string;
  proposals: readonly Proposal[];
  changes: CalibrationChanges;
  mayChange: boolean;
  unsaved: boolean;
}) {
  const busy = changes.apply.isPending || changes.dismiss.isPending;
  return (
    <div className="ce-calibration__proposals">
      <h3 className="ui-label">{rw("calibration.proposals")}</h3>
      {proposals.length === 0 ? (
        <p className="ce-calibration__muted">{rw("calibration.noProposals")}</p>
      ) : (
        <ul className="ce-calibration__list">
          {proposals.map((proposal) => (
            <li key={proposal.key} className="ce-calibration__proposal">
              <span className="ce-calibration__change">
                {rw(proposalKey(proposal.kind), { value: proposal.value })}
                <span className="ce-calibration__muted ui-small">
                  {rw("calibration.signals", { count: proposal.signals })}
                </span>
              </span>
              <span className="ce-calibration__call" hidden={!mayChange}>
                <Button
                  busy={
                    changes.apply.isPending && changes.apply.variables.body.key === proposal.key
                  }
                  disabled={busy || unsaved}
                  onClick={() => {
                    changes.apply.mutate(
                      { path: { id: personaId }, body: { key: proposal.key } },
                      {
                        onSuccess: (saved) =>
                          toast(rw("calibration.applied", { version: saved.version })),
                      },
                    );
                  }}
                >
                  {rw("calibration.apply")}
                </Button>
                <Button
                  variant="quiet"
                  busy={
                    changes.dismiss.isPending && changes.dismiss.variables.body.key === proposal.key
                  }
                  disabled={busy}
                  onClick={() => {
                    changes.dismiss.mutate({
                      path: { id: personaId },
                      body: { key: proposal.key },
                    });
                  }}
                >
                  {rw("calibration.dismiss")}
                </Button>
              </span>
            </li>
          ))}
        </ul>
      )}
      {unsaved && mayChange && proposals.length > 0 ? (
        <p className="ce-calibration__muted ui-small">{rw("calibration.unsaved")}</p>
      ) : null}
      <ApiProblem area="review" error={changes.apply.error ?? changes.dismiss.error} />
    </div>
  );
}
