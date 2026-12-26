/**
 * The phone's chrome (T-090, CR-114; boards MobileHome and Responsive): a top
 * bar with the workspace, Search and Menu, and a bottom bar of the sections
 * marked `tab` in src/config/nav.ts plus More, which opens the menu sheet.
 * While the tab bar shows, its More is the one way to the menu, so the top
 * bar drops its Menu button; focus screens without tabs keep it (CR-123, UI-23).
 */
import { Button, Icon, NavItem } from "@ce/ui";
import { Link, useRouterState } from "@tanstack/react-router";
import { APP_ROUTES } from "@ce/core/app-routes";
import { mainNav, navEntryOf } from "../../config/nav.ts";
import { t } from "../../messages/index.ts";
import { st } from "./messages.ts";
import { useNavCounts } from "./nav-counts.ts";
import { WorkspaceSwitcher } from "./workspace-switcher.tsx";

export interface PhoneBarProps {
  onOpenMenu: () => void;
}

export function PhoneTopBar({
  onOpenMenu,
  onOpenCommand,
  tabs,
}: PhoneBarProps & { onOpenCommand: () => void; tabs: boolean }) {
  return (
    <header className="ce-app-topbar">
      <div className="ce-app-topbar__workspace">
        <WorkspaceSwitcher />
      </div>
      <Button variant="quiet" className="ce-app-icon-btn" onClick={onOpenCommand}>
        <Icon name="search" />
        <span className="sr-only">{t("command.open")}</span>
      </Button>
      {tabs ? null : (
        <Button
          variant="quiet"
          className="ce-app-icon-btn"
          aria-haspopup="dialog"
          onClick={onOpenMenu}
        >
          <Icon name="moreActions" />
          <span className="sr-only">{t("nav.menu")}</span>
        </Button>
      )}
    </header>
  );
}

export function PhoneTabBar({ onOpenMenu }: PhoneBarProps) {
  const current = useRouterState({ select: (state) => navEntryOf(state.location.pathname)?.id });
  const counts = useNavCounts();
  return (
    <nav aria-label={t("nav.label")} className="ce-app-tabs">
      {mainNav
        .filter((entry) => entry.tab === true)
        .map((entry) => (
          <NavItem
            key={entry.id}
            asChild
            icon={entry.icon}
            label={t(entry.label)}
            current={entry.id === current}
            className="ce-app-tabs__tab"
            {...counts(entry.id)}
          >
            {entry.to === undefined ? (
              <Link to={APP_ROUTES.section} params={{ section: entry.id }} />
            ) : (
              <Link to={entry.to} activeOptions={{ exact: true }} />
            )}
          </NavItem>
        ))}
      <NavItem asChild icon="moreActions" label={st("more")} className="ce-app-tabs__tab">
        <button type="button" aria-haspopup="dialog" onClick={onOpenMenu} />
      </NavItem>
    </nav>
  );
}
