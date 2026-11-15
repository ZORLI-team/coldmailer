/** What people see while the app finds its API and their session: quiet skeleton lines. */
import { Skeleton } from "@ce/ui";
import { t } from "../../messages/index.ts";

export function LoadingScreen() {
  return (
    <div className="ce-app-center" role="status" aria-live="polite">
      <span className="sr-only">{t("app.loading")}</span>
      <div className="ce-app-center__card" aria-hidden="true">
        <Skeleton className="ce-app-skeleton--title" />
        <Skeleton />
        <Skeleton />
      </div>
    </div>
  );
}
