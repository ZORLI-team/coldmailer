/** Pages outside the app shell (sign-in, setup, errors): one centred column with the wordmark. */
import type { ReactNode } from "react";
import { t } from "../../messages/index.ts";
import { MAIN_ID, SkipToMain } from "./skip-to-main.tsx";

export function PublicLayout({ children }: { children: ReactNode }) {
  return (
    <div className="ce-app-public">
      <SkipToMain />
      <header className="ce-app-public__head">
        <span className="ce-wordmark">
          {t("app.name")}
          <sup>{t("app.nameMark")}</sup>
        </span>
      </header>
      <main id={MAIN_ID} tabIndex={-1} className="ce-app-public__main">
        {children}
      </main>
    </div>
  );
}
