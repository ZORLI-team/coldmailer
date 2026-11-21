/**
 * What needs a person's attention, above the table (AC-F017-4): a Google app
 * in Testing (its sign-ins end after 7 days), a broken app, and a Microsoft
 * secret that expires soon or has expired.
 */
import { Notice } from "@ce/ui";
import { t } from "../../../../messages/index.ts";
import type { ProviderApp } from "../queries.ts";
import { providerName } from "./labels.ts";

function noticeOf(app: ProviderApp) {
  const { name } = app;
  const days = app.health.secretExpiresInDays ?? 0;
  switch (app.health.status) {
    case "testing":
      return {
        title: t("providerApps.notice.testingTitle", { name }),
        text: t("providerApps.notice.testingText"),
      };
    case "broken":
      return {
        title: t("providerApps.notice.brokenTitle", { name }),
        text: t("providerApps.notice.brokenText", { provider: providerName(app) }),
      };
    case "secret_expiring":
      return {
        title: t("providerApps.notice.expiringTitle", { name, days }),
        text: t("providerApps.notice.expiringText"),
      };
    case "secret_expired":
      return {
        title: t("providerApps.notice.expiredTitle", { name }),
        text: t("providerApps.notice.expiredText"),
      };
    default:
      return null;
  }
}

export function AppNotices({ apps }: { apps: readonly ProviderApp[] }) {
  return (
    <>
      {apps.map((app) => {
        const notice = noticeOf(app);
        if (notice === null) return null;
        return (
          <Notice key={app.id} tone="caution" title={notice.title}>
            {notice.text}
          </Notice>
        );
      })}
    </>
  );
}
