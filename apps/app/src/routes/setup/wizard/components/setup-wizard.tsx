/**
 * The first-run setup wizard (T-091, CR-114, F-009), replacing the setup
 * checklist: welcome, then six steps (setup code, vault key, connect
 * BuildBase, first admin, webhook, optional AI agents) and a finished page
 * with a health check. It runs on the setup routes and the deployment
 * routes that already exist; nothing about setup's rules changes.
 *
 * Where the admin stands comes from the server each time the page opens
 * (`steps.ts`): what is done shows as done and can be passed, and the page
 * resumes at the first step not done. Before setup only this page opens
 * (AC-F009-1); once BuildBase is saved the app reloads its configuration and
 * offers sign-in, and the first person to sign in from the browser that
 * entered the setup code becomes the instance admin (AC-F009-3). After that
 * only an instance admin may change setup (AC-F009-4).
 */
import {
  apiQueryKey,
  isApiError,
  useGetDeployment,
  useGetSetupStatus,
  useReadSession,
  useVerifySetup,
} from "@ce/client";
import { Button, Loading, Notice } from "@ce/ui";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type ReactNode } from "react";
import { ApiProblem } from "../../../../components/problem/api-problem.tsx";
import type { Deployment } from "../../../../lib/deployment.ts";
import type { SetupAccess, SetupStatus } from "../../components/access.ts";
import { DonePage } from "./done-page.tsx";
import { ReauthNotice, takeReauthStep, useRememberStepOnReauth } from "./reauth-return.tsx";
import { adminStateOf, StepContent } from "./step-content.tsx";
import { Footer, StepFrame, WizardHeader } from "./frame.tsx";
import { wt, type WizardKey } from "./messages.ts";
import {
  agentsSkip,
  canOpen,
  doneSteps,
  resumeAt,
  stepAfter,
  stepBefore,
  apiHost,
  type Done,
  type Place,
  type StepId,
} from "./steps.ts";
import { Welcome } from "./welcome.tsx";
import "../../../../styles/screens/setup-wizard.css";

const CONTINUE_HINT: Record<StepId, WizardKey | null> = {
  code: "code.continueHint",
  vault: "vault.continueHint",
  buildbase: "buildbase.continueHint",
  admin: "admin.continueHint",
  webhook: "webhook.continueHint",
  agents: null,
};

/** The page before the server has answered, or with only a notice to show. */
function Plain({ children }: { children: ReactNode }) {
  return (
    <div className="ce-wizard">
      <WizardHeader where={wt("header.label")} />
      <div className="ce-wizard__page">{children}</div>
    </div>
  );
}

export function SetupWizard({ deployment }: { deployment: Deployment }) {
  const queryClient = useQueryClient();
  // Also the API's first boot for setup: the first read issues the setup code (D-024).
  const publicStatus = useGetSetupStatus(undefined, { retry: false });
  const asAdmin = useVerifySetup();
  const recheck = useVerifySetup();
  const [access, setAccess] = useState<SetupAccess | null>(null);
  const [status, setStatus] = useState<SetupStatus | null>(null);
  const [webhookSaved, setWebhookSaved] = useState(false);
  const [started, setStarted] = useState(false);
  // Back from a fresh sign-in a setup action asked for: the same step (CR-117).
  const [returnedTo] = useState(takeReauthStep);
  const [viewing, setViewing] = useState<Place | null>(returnedTo);
  const [agentsSkipped, setAgentsSkipped] = useState(() => agentsSkip.read());
  const ready = deployment.status === "ready";

  // Once BuildBase is set up, a signed-in instance admin needs no code.
  const { mutate: verifyAsAdmin } = asAdmin;
  useEffect(() => {
    if (!ready) return;
    verifyAsAdmin(
      { body: {} },
      {
        onSuccess: (answer) => {
          setAccess({ via: "admin" });
          setStatus(answer.setup);
        },
      },
    );
  }, [ready, verifyAsAdmin]);

  const admin = access?.via === "admin";
  const overview = useGetDeployment({}, { enabled: admin });
  const session = useReadSession({}, { enabled: admin });
  const user = session.data?.session.user;
  const signedInAs = admin && user !== undefined ? user.name || user.email : null;

  const notAdmin = isApiError(asAdmin.error, "setup.not_instance_admin");
  const claimed = status?.adminClaimed ?? publicStatus.data?.adminClaimed;
  // Signed in without the code while nobody is admin yet: the code still makes them admin.
  const canClaim = notAdmin && access === null && claimed === false;
  const someoneElse = notAdmin && access === null && !canClaim;
  // An admin's progress needs the saved deployment too (the webhook secret, the agent client).
  const checking =
    publicStatus.isPending ||
    (ready && !asAdmin.isSuccess && !asAdmin.isError) ||
    (admin && overview.isPending);

  const refreshDeployment = () => {
    void queryClient.invalidateQueries({ queryKey: ["getDeployment"] });
  };
  const reloadConfig = () => {
    void queryClient.invalidateQueries({ queryKey: apiQueryKey("getConfig") });
  };
  const onAccepted = (token: string, answer: SetupStatus, via: "token" | "admin") => {
    setAccess(via === "admin" ? { via: "admin" } : { via: "token", token });
    setStatus(answer);
  };
  const checkVault = () => {
    if (access === null) {
      void publicStatus.refetch();
      return;
    }
    recheck.mutate(
      { body: access.via === "token" ? { token: access.token } : {} },
      {
        onSuccess: (answer) => {
          setStatus(answer.setup);
        },
      },
    );
  };

  const done: Done = doneSteps({
    publicStatus: publicStatus.data,
    status,
    codeAccepted: access !== null,
    ready,
    admin,
    webhookSaved,
    agentClientId: overview.data?.agentClient.clientId,
  });
  const welcome = !started && viewing === null && !done.code;
  let place: Place =
    viewing !== null && canOpen(viewing, done) ? viewing : resumeAt(done, agentsSkipped);
  // Sign-in and everything after it wait for the app to load BuildBase's details.
  if (!ready && place !== "code" && place !== "vault") place = "buildbase";
  // Stay on the step the page opened at while it is done; Continue moves on.
  const settled = !checking && !someoneElse && !welcome;
  useEffect(() => {
    if (settled && viewing === null) setViewing(place);
  }, [settled, viewing, place]);
  useRememberStepOnReauth(place);

  if (checking)
    return (
      <Plain>
        <Loading shape="row" label={wt("loading")} />
      </Plain>
    );
  // Without the server's answer there is no telling where setup stands, so it never guesses (CR-226).
  const unread = [publicStatus, ...(admin ? [overview] : [])].find((read) => read.isLoadingError);
  if (unread !== undefined)
    return (
      <Plain>
        <ApiProblem area="setup" error={unread.error} />
        <span>
          <Button busy={unread.isFetching} onClick={() => void unread.refetch()}>
            {wt("tryAgain")}
          </Button>
        </span>
      </Plain>
    );
  if (someoneElse)
    return (
      <Plain>
        <Notice tone="caution" title={wt("notAdmin.title")}>
          {wt("notAdmin.text")}
        </Notice>
      </Plain>
    );
  if (welcome)
    return (
      <Welcome
        onStart={() => {
          setStarted(true);
          setViewing("code");
        }}
      />
    );
  const worker = apiHost(deployment.apiBaseUrl);

  if (place === "done")
    return (
      <DonePage
        worker={worker}
        signedInAs={signedInAs}
        agentsDone={done.agents}
        onAgents={() => {
          setViewing("agents");
        }}
        onReview={() => {
          setViewing("code");
        }}
      />
    );

  const step: StepId = place;
  const next = () => {
    setViewing(stepAfter(step));
  };
  const before = stepBefore(step);
  const onBack =
    before !== null
      ? () => {
          setViewing(before);
        }
      : done.code
        ? null
        : () => {
            setStarted(false);
            setViewing(null);
          };

  let primary: ReactNode = (
    <Button variant="primary" disabled={!done[step]} onClick={next}>
      {wt("continue")}
    </Button>
  );
  if (step === "buildbase" && done.buildbase && !ready)
    primary = (
      <Button variant="primary" onClick={reloadConfig}>
        {wt("buildbase.continue")}
      </Button>
    );
  if (step === "agents")
    primary = (
      <Button
        variant="primary"
        onClick={() => {
          if (!done.agents) {
            agentsSkip.save();
            setAgentsSkipped(true);
          }
          setViewing("done");
        }}
      >
        {done.agents ? wt("finish") : wt("skip")}
      </Button>
    );
  const hintKey = CONTINUE_HINT[step];
  const hint = done[step] || hintKey === null ? null : wt(hintKey);

  return (
    <StepFrame
      place={step}
      done={done}
      onOpen={setViewing}
      signedInAs={signedInAs}
      footer={<Footer onBack={onBack} hint={hint} primary={primary} />}
    >
      {returnedTo === step ? <ReauthNotice /> : null}
      <StepContent
        step={step}
        done={done}
        ready={ready}
        access={access}
        status={status}
        kind={publicStatus.data?.access}
        worker={worker}
        apiBaseUrl={deployment.apiBaseUrl}
        adminState={adminStateOf(admin, canClaim)}
        vault={{
          checking: recheck.isPending || publicStatus.isFetching,
          error: recheck.error,
          onCheck: checkVault,
        }}
        overview={overview.data}
        onAccepted={onAccepted}
        onSaved={setStatus}
        onWebhookSaved={() => {
          setWebhookSaved(true);
          refreshDeployment();
        }}
        onAgentsChanged={refreshDeployment}
      />
    </StepFrame>
  );
}
