/**
 * What needs a person's attention, above the table (AC-F017-4): a Google app
 * in Testing (its sign-ins end after 7 days), a broken app, and a Microsoft
 * secret that expires soon or has expired.
 */
import { Notice } from "@ce/ui";
import { paw } from "./messages.ts";
import type { ProviderApp } from "../queries.ts";
import { providerName } from "./labels.ts";

function noticeOf(app: ProviderApp) {
  const { name } = app;
  const days = app.health.secretExpiresInDays ?? 0;
  switch (app.health.status) {
    case "testing":
      return {
        title: paw("providerApps.notice.testingTitle", { name }),
        text: paw("providerApps.notice.testingText"),
      };
    case "broken":
      return {
        title: paw("providerApps.notice.brokenTitle", { name }),
        text: paw("providerApps.notice.brokenText", { provider: providerName(app) }),
      };
    case "secret_expiring":
      return {
        title: paw("providerApps.notice.expiringTitle", { name, days }),
        text: paw("providerApps.notice.expiringText"),
      };
    case "secret_expired":
      return {
        title: paw("providerApps.notice.expiredTitle", { name }),
        text: paw("providerApps.notice.expiredText"),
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
