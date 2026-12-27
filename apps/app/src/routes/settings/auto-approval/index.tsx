/**
 * `/settings/auto-approval` (CR-241): the checklist by which strong first
 * emails are approved without being read. Everyone sees it; Owners and
 * Admins (`settings.update`) change it, turn it on or off, and take back
 * what has not been sent.
 */
import { Loading, Notice, toast } from "@ce/ui";
import { createFileRoute } from "@tanstack/react-router";
import { ApiProblem } from "../../../components/problem/api-problem.tsx";
import { SettingsHeader } from "../components/settings-header.tsx";
import { SettingsLock } from "../components/settings-lock.tsx";
import { ChecklistForm } from "./components/checklist-form.tsx";
import { auw } from "./components/messages.ts";
import { CampaignProgress, NewestApprovals } from "./components/progress.tsx";
import { useAutoApproval, useAutoApprovalChanges, type AutoApproval } from "./queries.ts";

export const Route = createFileRoute("/settings/auto-approval/")({
  component: AutoApprovalScreen,
});

function Checklist({ saved }: { saved: AutoApproval }) {
  const { save, takeBack } = useAutoApprovalChanges();
  const busy = save.isPending || takeBack.isPending;
  const { version } = saved;
  return (
    <>
      {saved.stopReason === null || saved.enabled ? null : (
        <Notice tone="caution" title={auw("auto.stopped.title")}>
          {auw("auto.stopped.text")}
        </Notice>
      )}
      {saved.takingBack ? (
        <Notice title={auw("auto.takingBack.title")}>{auw("auto.takingBack.text")}</Notice>
      ) : null}
      <ApiProblem area="contactFinding" error={save.error ?? takeBack.error} />
      <ChecklistForm
        // A newer version, someone else's too, is shown as saved.
        key={version}
        saved={saved}
        busy={busy}
        onSave={(next, said) => {
          takeBack.reset();
          save.mutate({ body: { ...next, version } }, { onSuccess: () => toast(said) });
        }}
      />
      <CampaignProgress saved={saved} />
      <NewestApprovals
        saved={saved}
        busy={busy}
        onTakeBack={() => {
          save.reset();
          takeBack.mutate({ body: { version } }, { onSuccess: () => toast(auw("auto.tookBack")) });
        }}
      />
    </>
  );
}

function AutoApprovalScreen() {
  const checklist = useAutoApproval();
  let body;
  if (checklist.isPending) body = <Loading shape="list" label={auw("auto.loading")} />;
  else if (checklist.isLoadingError)
    body = <ApiProblem area="contactFinding" error={checklist.error} />;
  else body = <Checklist saved={checklist.data} />;
  return (
    <div className="ce-app-page ce-settings">
      <SettingsHeader title={auw("auto.title")} text={auw("auto.text")} />
      <SettingsLock>{body}</SettingsLock>
    </div>
  );
}
