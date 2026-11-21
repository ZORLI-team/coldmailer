/**
 * The setup page (F-009, D-024): a checklist of what is done and what is
 * left (setup code, vault key, BuildBase, app address, first admin, webhook
 * secret) with the form for the next step. Before setup only this page opens
 * (AC-F009-1). Once BuildBase is saved the app reloads its configuration and
 * offers sign-in; the first person to sign in from the browser that entered
 * the setup code becomes the instance admin and comes back here, where only
 * an instance admin may change setup again (AC-F009-3, AC-F009-4).
 */
import { apiQueryKey, isApiError, useGetSetupStatus, useVerifySetup } from "@ce/client";
import { Button, Notice, Skeleton } from "@ce/ui";
import { useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { HOME_SECTION } from "../../../config/public-paths.ts";
import type { Deployment } from "../../../lib/deployment.ts";
import { t } from "../../../messages/index.ts";
import type { SetupAccess, SetupStatus } from "./access.ts";
import { AdminStep } from "./admin-step.tsx";
import { BuildBaseStep } from "./buildbase-step.tsx";
import { checklistItems, vaultReady } from "./checklist.ts";
import { OriginsStep } from "./origins-step.tsx";
import { SetupProgress } from "./setup-progress.tsx";
import { TokenStep } from "./token-step.tsx";
import { VaultNotice } from "./vault-notice.tsx";
import { WebhookStep } from "./webhook-step.tsx";

export function SetupScreen({ deployment }: { deployment: Deployment }) {
  const queryClient = useQueryClient();
  // Also the API's first boot for setup: the first read issues the setup code (D-024).
  const publicStatus = useGetSetupStatus(undefined, { retry: false });
  const asAdmin = useVerifySetup();
  const [access, setAccess] = useState<SetupAccess | null>(null);
  const [status, setStatus] = useState<SetupStatus | null>(null);
  const [webhookSaved, setWebhookSaved] = useState(false);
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

  const reloadConfig = () => {
    void queryClient.invalidateQueries({ queryKey: apiQueryKey("getConfig") });
  };
  const notAdmin = isApiError(asAdmin.error, "setup.not_instance_admin");
  const claimed = status?.adminClaimed ?? publicStatus.data?.adminClaimed;
  // Signed in without the code while nobody is admin yet: the code still makes them admin.
  const canClaim = notAdmin && access === null && claimed === false;
  const settled = !(ready && asAdmin.isPending) && !notAdmin;
  const savedWithToken = access?.via === "token" && status?.status === "complete" && !ready;
  const checklist = {
    publicStatus: publicStatus.data,
    status,
    accessDone: access !== null,
    ready,
    webhookSaved,
  };
  const show = {
    adminDone: access?.via === "admin",
    buildBaseForm: access !== null && !savedWithToken,
    origins: access !== null && status?.appOrigins != null,
    savedNotice: savedWithToken,
    signIn: ready && access?.via !== "admin" && settled,
    token: (access === null && settled && claimed !== true) || canClaim,
  };
  const onAccepted = (token: string, answer: SetupStatus, via: "token" | "admin") => {
    setAccess(via === "admin" ? { via: "admin" } : { via: "token", token });
    setStatus(answer);
  };

  return (
    <section className="ce-app-setup" aria-labelledby="setup-title">
      <h1 id="setup-title" className="ui-display">
        {t("setup.title")}
      </h1>
      <p className="ui-body">{t("setup.text")}</p>
      <SetupProgress items={checklistItems(checklist)} />
      {vaultReady(checklist) === false ? <VaultNotice status={status} /> : null}
      {(ready && asAdmin.isPending) || publicStatus.isPending ? (
        <Skeleton className="ce-app-skeleton--row" />
      ) : null}
      {notAdmin && !canClaim ? (
        <Notice tone="caution" title={t("setup.notAdmin.title")}>
          {t("setup.notAdmin.text")}
        </Notice>
      ) : null}
      {show.adminDone ? (
        <Notice
          tone="neutral"
          title={t("setup.done.title")}
          actions={
            <>
              <Button asChild>
                <Link to="/$section" params={{ section: HOME_SECTION }}>
                  {t("setup.done.action")}
                </Link>
              </Button>
              <Button asChild>
                <Link to="/settings/deployment">{t("setup.done.deployment")}</Link>
              </Button>
            </>
          }
        >
          {t("setup.done.text")}
        </Notice>
      ) : null}
      {show.adminDone ? (
        <WebhookStep
          apiBaseUrl={deployment.apiBaseUrl}
          onSaved={() => {
            setWebhookSaved(true);
          }}
        />
      ) : null}
      {show.buildBaseForm && access !== null ? (
        <BuildBaseStep
          access={access}
          saved={status?.buildbase ?? null}
          onSaved={setStatus}
          primary={!show.adminDone}
        />
      ) : null}
      {show.origins && access !== null && status?.appOrigins != null ? (
        <OriginsStep access={access} origins={status.appOrigins} onSaved={setStatus} />
      ) : null}
      {show.savedNotice ? (
        <Notice
          tone="neutral"
          title={t("setup.saved.title")}
          actions={
            <Button variant="primary" onClick={reloadConfig}>
              {t("setup.saved.action")}
            </Button>
          }
        >
          {t("setup.saved.text")}
        </Notice>
      ) : null}
      {show.signIn ? <AdminStep /> : null}
      {show.token ? (
        <TokenStep kind={publicStatus.data?.access} claim={canClaim} onAccepted={onAccepted} />
      ) : null}
    </section>
  );
}
