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
import { useViewport } from "./viewport.ts";
import { t } from "../../messages/index.ts";
import { st } from "./messages.ts";
import { useNavCounts } from "./nav-counts.ts";
import { PauseAllButton } from "./pause-all.tsx";
import { SettingsNav } from "./settings-nav.tsx";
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
  const counts = useNavCounts();
  return (
    <Nav label={t("nav.label")}>
      {mainNav.map((entry) => {
        const current = section === entry.id || entry.to === `/${section}`;
        return (
          <Fragment key={entry.id}>
            <NavItem
              asChild
              icon={entry.icon}
              label={t(entry.label)}
              current={current}
              {...counts(entry.id)}
            >
              {entry.to === undefined ? (
                <Link to="/$section" params={{ section: entry.id }} />
              ) : (
                <Link to={entry.to} activeOptions={{ exact: entry.to === "/" }} />
              )}
            </NavItem>
            {/* Where the open section may list its own views (the inbox's labels, CR-135). */}
            {current ? <div className="ce-app-nav__slot" data-nav-slot={entry.id} /> : null}
            {current && entry.id === "campaigns" ? <CampaignsNav /> : null}
          </Fragment>
        );
      })}
    </Nav>
  );
}

/** Campaigns' two lists under Campaigns while it is open (CR-135). */
function CampaignsNav() {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  return (
    <nav aria-label={st("campaignsNav.label")} className="ce-app-subnav">
      <div className="ce-app-subnav__group">
        <Link
          to="/campaigns"
          className="ce-app-subnav__item"
          aria-current={pathname === "/campaigns" ? "page" : undefined}
        >
          <span className="ce-app-subnav__label">{st("campaignsNav.all")}</span>
        </Link>
        <Link
          to="/campaigns/do-not-contact"
          className="ce-app-subnav__item"
          aria-current={pathname === "/campaigns/do-not-contact" ? "page" : undefined}
        >
          <span className="ce-app-subnav__label">{st("campaignsNav.doNotContact")}</span>
        </Link>
      </div>
    </nav>
  );
}

/** Connect an agent and settings, apart from the sections. */
export function AccountLinks() {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  // The tablet's icon rail has no room for the sections' list (CR-135).
  const rail = useViewport() === "tablet";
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
      {firstSegment(pathname) === "settings" && !agent && !rail ? <SettingsNav /> : null}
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
