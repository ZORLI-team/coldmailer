/** What people see while the app finds its API and their session: @ce/ui's loading screen. */
import { LoadingScreen as UiLoadingScreen } from "@ce/ui";
import { t } from "../../messages/index.ts";

export function LoadingScreen() {
  return <UiLoadingScreen label={t("app.loading")} />;
}
