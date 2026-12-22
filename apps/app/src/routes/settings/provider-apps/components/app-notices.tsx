/**
 * What needs a person's attention, above the table (AC-F017-4): a Google app
 * in Testing (its sign-ins end after 7 days), and a broken app.
 */
import { Notice } from "@ce/ui";
import { paw } from "./messages.ts";
import type { ProviderApp } from "../queries.ts";
import { providerName } from "./labels.ts";

function noticeOf(app: ProviderApp) {
  const { name } = app;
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
