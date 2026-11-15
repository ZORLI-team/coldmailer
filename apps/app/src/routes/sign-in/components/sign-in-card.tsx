/**
 * Sends people to BuildBase's hosted sign-in page, which offers every way
 * the organisation allows, and on their return goes on to the page they
 * first asked for (kept across the round trip, AC-F015-3).
 */
import { useSaaSAuth } from "@buildbase/sdk/react";
import { Button, Icon, Notice } from "@ce/ui";
import { useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { pendingRedirect } from "../../../lib/pending-redirect.ts";
import { t } from "../../../messages/index.ts";

export function SignInCard({ redirect }: { redirect?: string | undefined }) {
  const { isAuthenticated, isLoading, isRedirecting, isSessionUnverified, signIn } = useSaaSAuth();
  const navigate = useNavigate();

  // Back from the hosted page: the provider has swapped the code, so go on.
  useEffect(() => {
    if (!isAuthenticated) return;
    void navigate({ href: pendingRedirect.peek(), replace: true }).then(() => {
      pendingRedirect.clear();
    });
  }, [isAuthenticated, navigate]);

  const busy = isLoading || isRedirecting || isAuthenticated;
  return (
    <section className="ce-app-card" aria-labelledby="sign-in-title">
      <h1 id="sign-in-title" className="ui-title">
        {t("signIn.title")}
      </h1>
      <p className="ui-body">{t("signIn.text")}</p>
      {isSessionUnverified ? (
        <Notice tone="caution" title={t("signIn.unreachableTitle")}>
          {t("signIn.unreachableText")}
        </Notice>
      ) : null}
      <Button
        variant="primary"
        size="lg"
        disabled={busy}
        aria-busy={busy}
        onClick={() => {
          pendingRedirect.save(redirect);
          void signIn();
        }}
      >
        <Icon name="personas" />
        {busy ? t("signIn.busy") : t("signIn.action")}
      </Button>
      <p className="ui-small">{t("signIn.note")}</p>
    </section>
  );
}
