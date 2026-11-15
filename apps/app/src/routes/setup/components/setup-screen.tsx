/**
 * The setup page (F-009): token, BuildBase, first admin, webhook secret.
 * Before setup only this page opens (AC-F009-1). Once BuildBase is saved the
 * app reloads its configuration and offers sign-in; the first person to sign
 * in becomes the instance admin and comes back here, where only an instance
 * admin may change setup again (AC-F009-3, AC-F009-4).
 */
import { apiQueryKey, isApiError, useVerifySetup } from "@ce/client";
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
import { SetupProgress } from "./setup-progress.tsx";
import { TokenStep } from "./token-step.tsx";
import { WebhookStep } from "./webhook-step.tsx";

export function SetupScreen({ deployment }: { deployment: Deployment }) {
  const queryClient = useQueryClient();
  const asAdmin = useVerifySetup();
  const [access, setAccess] = useState<SetupAccess | null>(null);
  const [status, setStatus] = useState<SetupStatus | null>(null);
  const [webhookSaved, setWebhookSaved] = useState(false);
  const ready = deployment.status === "ready";

  // Once BuildBase is set up, a signed-in instance admin needs no token.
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
  const settled = !(ready && asAdmin.isPending) && !notAdmin;
  const savedWithToken = access?.via === "token" && status?.status === "complete" && !ready;
  const show = {
    adminDone: access?.via === "admin",
    buildBaseForm: access !== null && !savedWithToken,
    savedNotice: savedWithToken,
    signIn: ready && access?.via !== "admin" && settled,
    token: access === null && settled,
  };

  return (
    <section className="ce-app-setup" aria-labelledby="setup-title">
      <h1 id="setup-title" className="ui-display">
        {t("setup.title")}
      </h1>
      <p className="ui-body">{t("setup.text")}</p>
      <SetupProgress
        accessDone={access !== null}
        buildBaseDone={ready || status?.status === "complete"}
        adminDone={status?.adminClaimed === true}
        webhookDone={webhookSaved}
      />
      {ready && asAdmin.isPending ? <Skeleton className="ce-app-skeleton--row" /> : null}
      {notAdmin ? (
        <Notice tone="caution" title={t("setup.notAdmin.title")}>
          {t("setup.notAdmin.text")}
        </Notice>
      ) : null}
      {show.adminDone ? (
        <Notice
          tone="neutral"
          title={t("setup.done.title")}
          actions={
            <Button asChild>
              <Link to="/$section" params={{ section: HOME_SECTION }}>
                {t("setup.done.action")}
              </Link>
            </Button>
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
        <TokenStep
          onAccepted={(token, answer) => {
            setAccess({ via: "token", token });
            setStatus(answer);
          }}
        />
      ) : null}
    </section>
  );
}
