/**
 * The app shell (F-015, design/screens/Main.dc.html): the left navigation on
 * wide screens, a drawer on phones, the header and the page. Pages render
 * into `children`; the skip link jumps to them.
 */
import { SheetContent, Sheet } from "@ce/ui";
import { useRouterState } from "@tanstack/react-router";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { t } from "../../messages/index.ts";
import { AppHeader } from "./app-header.tsx";
import { AppNav } from "./app-nav.tsx";
import { CommandMenu, useCommandShortcut } from "./command-menu.tsx";
import { MAIN_ID, SkipToMain } from "./skip-to-main.tsx";

export function AppShell({ children }: { children: ReactNode }) {
  const [navOpen, setNavOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  useEffect(() => {
    setNavOpen(false);
  }, [pathname]);
  const openCommand = useCallback(() => {
    setCommandOpen(true);
  }, []);
  useCommandShortcut(openCommand);

  return (
    <div className="ce-app">
      <SkipToMain />
      <aside className="ce-app__side">
        <AppNav />
      </aside>
      <div className="ce-app__body">
        <AppHeader
          onOpenNav={() => {
            setNavOpen(true);
          }}
          onOpenCommand={openCommand}
        />
        <main id={MAIN_ID} tabIndex={-1} className="ce-app__main">
          {children}
        </main>
      </div>
      <Sheet open={navOpen} onOpenChange={setNavOpen}>
        <SheetContent
          className="ce-app-nav-sheet"
          title={t("nav.label")}
          closeLabel={t("app.close")}
        >
          <AppNav />
        </SheetContent>
      </Sheet>
      <CommandMenu open={commandOpen} onOpenChange={setCommandOpen} />
    </div>
  );
}
