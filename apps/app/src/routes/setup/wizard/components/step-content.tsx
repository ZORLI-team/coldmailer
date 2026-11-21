/**
 * The content of the wizard's current step (T-091), with what each step
 * needs from the wizard: access, the setup status, the saved deployment and
 * the handlers that move setup on.
 */
import type { useGetDeployment } from "@ce/client";
import { Skeleton } from "@ce/ui";
import type { SetupAccess, SetupStatus } from "../../components/access.ts";
import { AdminStep, type AdminState } from "./admin-step.tsx";
import { AgentsStep } from "./agents-step.tsx";
import { BuildBaseStep } from "./buildbase-step.tsx";
import { CodeStep } from "./code-step.tsx";
import { wt } from "./messages.ts";
import type { Done, StepId } from "./steps.ts";
import { VaultStep } from "./vault-step.tsx";
import { WebhookStep } from "./webhook-step.tsx";

export function adminStateOf(admin: boolean, canClaim: boolean): AdminState {
  if (admin) return "admin";
  return canClaim ? "claim" : "signed_out";
}

export interface StepProps {
  step: StepId;
  done: Done;
  ready: boolean;
  access: SetupAccess | null;
  status: SetupStatus | null;
  kind: Parameters<typeof CodeStep>[0]["kind"];
  worker: string | null;
  apiBaseUrl: string;
  adminState: AdminState;
  vault: {
    checking: boolean;
    error: Parameters<typeof VaultStep>[0]["error"];
    onCheck: () => void;
  };
  overview: ReturnType<typeof useGetDeployment>["data"];
  onAccepted: Parameters<typeof CodeStep>[0]["onAccepted"];
  onSaved: (status: SetupStatus) => void;
  onWebhookSaved: () => void;
  onAgentsChanged: () => void;
}

/** The step's own content. */
export function StepContent(props: StepProps) {
  const { step, done, status, overview } = props;
  switch (step) {
    case "code":
      return (
        <CodeStep
          accepted={props.access !== null}
          saved={done.buildbase}
          worker={props.worker}
          kind={props.kind}
          onAccepted={props.onAccepted}
        />
      );
    case "vault":
      return (
        <VaultStep
          ok={done.vault}
          detail={status?.vault.status === "error" ? status.vault.message : null}
          worker={props.worker}
          {...props.vault}
        />
      );
    case "buildbase":
      return (
        <BuildBaseStep
          access={props.access}
          status={status}
          saved={done.buildbase}
          ready={props.ready}
          onSaved={props.onSaved}
        />
      );
    case "admin":
      return (
        <AdminStep
          state={props.adminState}
          kind={props.kind}
          onAccepted={props.onAccepted}
          codeEntered={props.access?.via === "token"}
        />
      );
    case "webhook":
      return (
        <WebhookStep
          apiBaseUrl={props.apiBaseUrl}
          savedMasked={overview?.webhookSecret?.masked ?? null}
          onSaved={props.onWebhookSaved}
        />
      );
    case "agents":
      return overview === undefined ? (
        <Skeleton className="ce-app-skeleton--row" aria-label={wt("loading")} />
      ) : (
        <AgentsStep
          apiBaseUrl={props.apiBaseUrl}
          saved={overview.agentClient}
          onChanged={props.onAgentsChanged}
        />
      );
  }
}
