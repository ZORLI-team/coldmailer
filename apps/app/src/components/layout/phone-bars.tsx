/**
 * The phone's chrome (T-090, CR-114; boards MobileHome and Responsive): a top
 * bar with the workspace, Search and Menu, and a bottom bar of the sections
 * marked `tab` in src/config/nav.ts plus More, which opens the menu sheet.
 */
import { Button, Icon, NavItem } from "@ce/ui";
import { Link, useRouterState } from "@tanstack/react-router";
import { mainNav } from "../../config/nav.ts";
import { t } from "../../messages/index.ts";
import { st } from "./messages.ts";
import { WorkspaceSwitcher } from "./workspace-switcher.tsx";

export interface PhoneBarProps {
  onOpenMenu: () => void;
}

export function PhoneTopBar({
  onOpenMenu,
  onOpenCommand,
}: PhoneBarProps & { onOpenCommand: () => void }) {
  return (
    <header className="ce-app-topbar">
      <div className="ce-app-topbar__workspace">
        <WorkspaceSwitcher />
      </div>
      <Button variant="quiet" className="ce-app-icon-btn" onClick={onOpenCommand}>
        <Icon name="search" />
        <span className="sr-only">{t("command.open")}</span>
      </Button>
      <Button
        variant="quiet"
        className="ce-app-icon-btn"
        aria-haspopup="dialog"
        onClick={onOpenMenu}
      >
        <Icon name="moreActions" />
        <span className="sr-only">{t("nav.menu")}</span>
      </Button>
    </header>
  );
}

export function PhoneTabBar({ onOpenMenu }: PhoneBarProps) {
  const section = useRouterState({
    select: (state) => state.location.pathname.split("/")[1] ?? "",
  });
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
            current={section === entry.id || entry.to === `/${section}`}
            className="ce-app-tabs__tab"
          >
            {entry.to === undefined ? (
              <Link to="/$section" params={{ section: entry.id }} />
            ) : (
              <Link to={entry.to} activeOptions={{ exact: entry.to === "/" }} />
            )}
          </NavItem>
        ))}
      <button
        type="button"
        className="ce-nav-item ce-app-tabs__tab"
        aria-haspopup="dialog"
        onClick={onOpenMenu}
      >
        <Icon name="moreActions" />
        <span className="ce-nav-item__label">{st("more")}</span>
      </button>
    </nav>
  );
}
