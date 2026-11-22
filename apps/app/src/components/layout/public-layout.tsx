/** Pages outside the app shell (sign-in, setup, errors): one centred column with the wordmark. */
import { Wordmark } from "@ce/ui";
import type { ReactNode } from "react";
import { MAIN_ID, SkipToMain } from "./skip-to-main.tsx";

export function PublicLayout({ children }: { children: ReactNode }) {
  return (
    <div className="ce-app-public">
      <SkipToMain />
      <header className="ce-app-public__head">
        <Wordmark />
      </header>
      <main id={MAIN_ID} tabIndex={-1} className="ce-app-public__main">
        {children}
      </main>
    </div>
  );
}
