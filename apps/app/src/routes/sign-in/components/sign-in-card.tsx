/**
 * Sends people to BuildBase's hosted sign-in page, which offers every way
 * the organisation allows, and on their return goes on to the page they
 * first asked for (kept across the round trip, AC-F015-3). A return that did
 * not sign anyone in is explained here, and only the button starts another
 * sign-in (CR-117).
 */
import { useSaaSAuth } from "@buildbase/sdk/react";
import { Button, Icon, Notice } from "@ce/ui";
import { useNavigate } from "@tanstack/react-router";
import { useEffect, useSyncExternalStore } from "react";
import { pendingRedirect, safePath } from "../../../lib/pending-redirect.ts";
import { signInFailure } from "../../../lib/sign-in-failure.ts";
import { t } from "../../../messages/index.ts";
import { st } from "./messages.ts";
import { SignInFailed } from "./sign-in-failed.tsx";
import { SignOutFailed } from "./sign-out-failed.tsx";
import { usePageTitle } from "../../../lib/page-title.ts";

export function SignInCard({ redirect }: { redirect?: string | undefined }) {
  usePageTitle(t("signIn.title"));
  const { isAuthenticated, isLoading, isRedirecting, isSessionUnverified, signIn } = useSaaSAuth();
  const navigate = useNavigate();
  const failed = useSyncExternalStore(signInFailure.subscribe, signInFailure.current);

  // Back from the hosted page: the provider has swapped the code, so go on.
  useEffect(() => {
    if (!isAuthenticated) return;
    void navigate({ href: safePath(redirect) ?? pendingRedirect.peek(), replace: true }).then(
      () => {
        pendingRedirect.clear();
      },
    );
  }, [isAuthenticated, navigate, redirect]);

  const busy = failed === null && (isLoading || isRedirecting || isAuthenticated);
  return (
    <section className="ce-app-card" aria-labelledby="sign-in-title">
      <h1 id="sign-in-title" className="ui-title">
        {t("signIn.title")}
      </h1>
      <p className="ui-body">{t("signIn.what")}</p>
      <p className="ui-body">{t("signIn.text")}</p>
      <SignOutFailed />
      {failed === null ? null : <SignInFailed code={failed} />}
      {isSessionUnverified ? (
        <Notice tone="caution" title={t("signIn.unreachableTitle")}>
          {t("signIn.unreachableText")}
        </Notice>
      ) : null}
      <Button
        busy={busy}
        variant="primary"
        size="lg"
        onClick={() => {
          signInFailure.clear();
          pendingRedirect.save(redirect);
          void signIn();
        }}
      >
        <Icon name="personas" />
        {busy ? t("signIn.busy") : failed === null ? t("signIn.action") : st("retry")}
      </Button>
      <p className="ui-small">{t("signIn.note")}</p>
    </section>
  );
}
