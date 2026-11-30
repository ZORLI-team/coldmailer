/**
 * The navigation (design/screens/Main.dc.html, AC-F015-5; redesign T-090,
 * CR-114): the workspace switcher, the main sections from src/config/nav.ts,
 * then Connect an agent, Pause all sending, settings and the signed-in
 * person. On a desktop it is the 232 px column; on a tablet the shell draws
 * it as a 72 px icon rail (src/styles/shell.css); on a phone the menu sheet
 * shows it.
 */
import { Nav, NavItem } from "@ce/ui";
import { Link, useRouterState } from "@tanstack/react-router";
import { Fragment } from "react";
import { mainNav } from "../../config/nav.ts";
import { t } from "../../messages/index.ts";
import { st } from "./messages.ts";
import { PauseAllButton } from "./pause-all.tsx";
import { UserMenu } from "./user-menu.tsx";
import { WorkspaceSwitcher } from "./workspace-switcher.tsx";

/** Where Connect an agent opens: its own settings screen (T-095). */
export const AGENT_PATH = "/settings/connect-agent";

function firstSegment(pathname: string): string {
  return pathname.split("/")[1] ?? "";
}

/** The main sections, as nav items. */
export function SectionLinks() {
  const section = useRouterState({ select: (state) => firstSegment(state.location.pathname) });
  return (
    <Nav label={t("nav.label")}>
      {mainNav.map((entry) => {
        const current = section === entry.id || entry.to === `/${section}`;
        return (
          <Fragment key={entry.id}>
            <NavItem asChild icon={entry.icon} label={t(entry.label)} current={current}>
              {entry.to === undefined ? (
                <Link to="/$section" params={{ section: entry.id }} />
              ) : (
                <Link to={entry.to} activeOptions={{ exact: entry.to === "/" }} />
              )}
            </NavItem>
            {/* Where the open section may list its own views (the inbox's labels, CR-135). */}
            {current ? <div className="ce-app-nav__slot" data-nav-slot={entry.id} /> : null}
          </Fragment>
        );
      })}
    </Nav>
  );
}

/** Connect an agent and settings, apart from the sections. */
export function AccountLinks() {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const agent = pathname.startsWith(AGENT_PATH);
  return (
    <Nav label={t("nav.accountLabel")}>
      <NavItem
        asChild
        icon="agentAction"
        label={st("agent")}
        current={agent}
        className="ce-app-nav__agent"
      >
        <Link to={AGENT_PATH} />
      </NavItem>
      <NavItem
        asChild
        icon="settings"
        label={t("nav.settings")}
        current={firstSegment(pathname) === "settings" && !agent}
      >
        {/* Exact, so the router does not also mark Settings on Connect an agent. */}
        <Link to="/settings" activeOptions={{ exact: true }} />
      </NavItem>
    </Nav>
  );
}

export function AppNav() {
  return (
    <div className="ce-app-nav">
      <WorkspaceSwitcher />
      <SectionLinks />
      <div className="ce-app-nav__foot">
        <PauseAllButton />
        <AccountLinks />
        <UserMenu />
      </div>
    </div>
  );
}
