/**
 * The app shell (F-015, design/screens/Main.dc.html; redesigned in T-090,
 * CR-114): one app in three shapes. A desktop (1200 px and up) has the
 * 232 px navigation; a tablet (834 to 1199 px) the same navigation drawn as
 * a 72 px icon rail; a phone (under 834 px) a top bar, a bottom bar of tabs
 * and a menu sheet. The search opens from the top of the navigation, so no bar
 * stands above a page on a tablet or a desktop (CR-205). An open inbox thread hides the phone's tabs so its
 * approve bar has the bottom of the screen (CR-118, `focus-screen.ts`). Pages render into `children`, the same in every shape;
 * the skip link jumps to them.
 */
import { useRouterState } from "@tanstack/react-router";
import { lazy, Suspense, useCallback, useEffect, useState, type ReactNode } from "react";
import { useHomeOnWorkspaceSwitch } from "../app/workspace-switch-home.ts";
import { useSetupPathMode } from "../../lib/setup-path-mode.ts";
import { AppNav } from "./app-nav.tsx";
import { CommandMenu, useCommandShortcut } from "./command-menu.tsx";
import { isFocusScreen } from "./focus-screen.ts";
import { MenuSheet } from "./menu-sheet.tsx";
import { PermissionKeysNotice } from "./permission-keys-notice.tsx";
import { PhoneTabBar, PhoneTopBar } from "./phone-bars.tsx";
import { MAIN_ID, SkipToMain } from "./skip-to-main.tsx";
import { useViewport } from "./viewport.ts";
import { WorkspaceNotice } from "./workspace-notice.tsx";

/** The setup bar (CR-151) loads only for a tab working through the steps. */
const SetupPath = lazy(async () => ({
  default: (await import("../../routes/home/components/setup-path.tsx")).SetupPath,
}));

export function AppShell({ children }: { children: ReactNode }) {
  const viewport = useViewport();
  const phone = viewport === "phone";
  const [menuOpen, setMenuOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const focus = useRouterState({ select: (state) => isFocusScreen(state.location) });
  const tabs = phone && !focus;
  const setup = useSetupPathMode();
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
  useHomeOnWorkspaceSwitch();

  return (
    <div className="ce-app" data-shape={viewport} data-tabs={tabs ? "" : undefined}>
      <SkipToMain />
      {phone ? null : (
        <aside className="ce-app__side">
          <AppNav onOpenCommand={openCommand} />
        </aside>
      )}
      <div className="ce-app__body">
        {phone ? (
          <PhoneTopBar onOpenMenu={openMenu} onOpenCommand={openCommand} tabs={tabs} />
        ) : null}
        <main id={MAIN_ID} tabIndex={-1} className="ce-app__main">
          <WorkspaceNotice />
          <PermissionKeysNotice />
          {setup ? (
            <Suspense fallback={null}>
              <SetupPath />
            </Suspense>
          ) : null}
          {children}
        </main>
      </div>
      {tabs ? <PhoneTabBar onOpenMenu={openMenu} /> : null}
      {phone ? <MenuSheet open={menuOpen} onOpenChange={setMenuOpen} /> : null}
      <CommandMenu open={commandOpen} onOpenChange={setCommandOpen} />
    </div>
  );
}
