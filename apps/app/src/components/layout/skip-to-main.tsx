/** The first stop for keyboard users: jumps past the navigation to the page. */
import { t } from "../../messages/index.ts";

export const MAIN_ID = "main";

export function SkipToMain() {
  return (
    <a className="ce-app-skip" href={`#${MAIN_ID}`}>
      {t("app.skipToMain")}
    </a>
  );
}
