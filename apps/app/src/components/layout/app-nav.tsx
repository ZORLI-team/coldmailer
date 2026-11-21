/**
 * The left navigation (design/screens/Main.dc.html, AC-F015-5): the workspace
 * switcher, the main sections from src/config/nav.ts, then settings and the
 * signed-in person.
 */
import { Nav, NavItem } from "@ce/ui";
import { Link, useRouterState } from "@tanstack/react-router";
import { mainNav } from "../../config/nav.ts";
import { t } from "../../messages/index.ts";
import { UserMenu } from "./user-menu.tsx";
import { WorkspaceSwitcher } from "./workspace-switcher.tsx";

function firstSegment(pathname: string): string {
  return pathname.split("/")[1] ?? "";
}

export function AppNav() {
  const section = useRouterState({ select: (state) => firstSegment(state.location.pathname) });
  return (
    <div className="ce-app-nav">
      <WorkspaceSwitcher />
      <Nav label={t("nav.label")}>
        {mainNav.map((entry) => (
          <NavItem
            key={entry.id}
            asChild
            icon={entry.icon}
            label={t(entry.label)}
            current={section === entry.id || entry.to === `/${section}`}
          >
            {entry.to === undefined ? (
              <Link to="/$section" params={{ section: entry.id }} />
            ) : (
              <Link to={entry.to} />
            )}
          </NavItem>
        ))}
      </Nav>
      <div className="ce-app-nav__foot">
        <Nav label={t("nav.accountLabel")}>
          <NavItem
            asChild
            icon="settings"
            label={t("nav.settings")}
            current={section === "settings"}
          >
            <Link to="/settings" />
          </NavItem>
        </Nav>
        <UserMenu />
      </div>
    </div>
  );
}
