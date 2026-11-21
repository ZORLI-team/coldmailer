/**
 * Step 3: sign in. The first person to sign in after BuildBase is saved
 * becomes the instance admin, and the setup token stops working (AC-F009-3).
 * They come back to this page to finish.
 */
import { useSaaSAuth } from "@buildbase/sdk/react";
import { Button, Icon } from "@ce/ui";
import { SETUP_PATH } from "../../../config/public-paths.ts";
import { pendingRedirect } from "../../../lib/pending-redirect.ts";
import { t } from "../../../messages/index.ts";

export function AdminStep() {
  const { signIn, isRedirecting, isLoading } = useSaaSAuth();
  return (
    <section className="ce-app-form" aria-labelledby="setup-admin-title">
      <h2 id="setup-admin-title" className="ui-title">
        {t("setup.admin.title")}
      </h2>
      <p className="ui-body">{t("setup.admin.text")}</p>
      <div className="ce-app-form__actions">
        <Button
          variant="primary"
          disabled={isRedirecting || isLoading}
          onClick={() => {
            pendingRedirect.save(SETUP_PATH);
            void signIn();
          }}
        >
          <Icon name="personas" />
          {t("setup.admin.action")}
        </Button>
      </div>
    </section>
  );
}
