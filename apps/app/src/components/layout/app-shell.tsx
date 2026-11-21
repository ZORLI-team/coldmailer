/**
 * The app shell (F-015, design/screens/Main.dc.html; redesigned in T-090,
 * CR-114): one app in three shapes. A desktop (1200 px and up) has the
 * 232 px navigation; a tablet (834 to 1199 px) the same navigation drawn as
 * a 72 px icon rail; a phone (under 834 px) a top bar, a bottom bar of tabs
 * and a menu sheet. Pages render into `children`, the same in every shape;
 * the skip link jumps to them.
 */
import { useRouterState } from "@tanstack/react-router";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { AppHeader } from "./app-header.tsx";
import { AppNav } from "./app-nav.tsx";
import { CommandMenu, useCommandShortcut } from "./command-menu.tsx";
import { MenuSheet } from "./menu-sheet.tsx";
import { PhoneTabBar, PhoneTopBar } from "./phone-bars.tsx";
import { MAIN_ID, SkipToMain } from "./skip-to-main.tsx";
import { useViewport } from "./viewport.ts";

export function AppShell({ children }: { children: ReactNode }) {
  const viewport = useViewport();
  const phone = viewport === "phone";
  const [menuOpen, setMenuOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  useEffect(() => {
    setMenuOpen(false);
  }, [pathname, phone]);
  const openCommand = useCallback(() => {
    setCommandOpen(true);
  }, []);
  const openMenu = useCallback(() => {
    setMenuOpen(true);
  }, []);
  useCommandShortcut(openCommand);

  return (
    <div className="ce-app" data-shape={viewport}>
      <SkipToMain />
      {phone ? null : (
        <aside className="ce-app__side">
          <AppNav />
        </aside>
      )}
      <div className="ce-app__body">
        {phone ? (
          <PhoneTopBar onOpenMenu={openMenu} onOpenCommand={openCommand} />
        ) : (
          <AppHeader onOpenCommand={openCommand} />
        )}
        <main id={MAIN_ID} tabIndex={-1} className="ce-app__main">
          {children}
        </main>
      </div>
      {phone ? (
        <>
          <PhoneTabBar onOpenMenu={openMenu} />
          <MenuSheet open={menuOpen} onOpenChange={setMenuOpen} />
        </>
      ) : null}
      <CommandMenu open={commandOpen} onOpenChange={setCommandOpen} />
    </div>
  );
}
