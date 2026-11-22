/**
 * The persona changes the marks and review rejections suggest (AC-F041-2):
 * each says what it changes and how many marks back it; Apply saves the
 * persona's next version with it, Dismiss keeps it from being suggested again.
 */
import { Button, toast } from "@ce/ui";
import { t } from "../../../../messages/index.ts";
import type { CalibrationChanges, Proposal } from "../../queries.ts";
import { proposalKey } from "../labels.ts";
import { ApiProblem } from "../../../../components/problem/api-problem.tsx";

export function Proposals({
  personaId,
  proposals,
  changes,
}: {
  personaId: string;
  proposals: readonly Proposal[];
  changes: CalibrationChanges;
}) {
  const busy = changes.apply.isPending || changes.dismiss.isPending;
  return (
    <div className="ce-calibration__proposals">
      <h3 className="ui-label">{t("calibration.proposals")}</h3>
      {proposals.length === 0 ? (
        <p className="ce-calibration__muted">{t("calibration.noProposals")}</p>
      ) : (
        <ul className="ce-calibration__list">
          {proposals.map((proposal) => (
            <li key={proposal.key} className="ce-calibration__proposal">
              <span className="ce-calibration__change">
                {t(proposalKey(proposal.kind), { value: proposal.value })}
                <span className="ce-calibration__muted ui-small">
                  {t("calibration.signals", { count: proposal.signals })}
                </span>
              </span>
              <span className="ce-calibration__call">
                <Button
                  disabled={busy}
                  onClick={() => {
                    changes.apply.mutate(
                      { path: { id: personaId }, body: { key: proposal.key } },
                      {
                        onSuccess: (saved) =>
                          toast(t("calibration.applied", { version: saved.version })),
                      },
                    );
                  }}
                >
                  {t("calibration.apply")}
                </Button>
                <Button
                  variant="quiet"
                  disabled={busy}
                  onClick={() => {
                    changes.dismiss.mutate({
                      path: { id: personaId },
                      body: { key: proposal.key },
                    });
                  }}
                >
                  {t("calibration.dismiss")}
                </Button>
              </span>
            </li>
          ))}
        </ul>
      )}
      <ApiProblem area="review" error={changes.apply.error ?? changes.dismiss.error} />
    </div>
  );
}
