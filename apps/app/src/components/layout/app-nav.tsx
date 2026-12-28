/**
 * The navigation (design/screens/Main.dc.html, AC-F015-5; redesign T-090,
 * CR-114): the workspace switcher and the search, the main sections from
 * src/config/nav.ts with Connect an agent and settings, then Pause all
 * sending and the signed-in person. The first and the last stay in place
 * and what is between them scrolls (CR-205). On a desktop it is the 232 px column; on a tablet the shell draws
 * it as a 72 px icon rail (src/styles/shell.css); on a phone the menu sheet
 * shows it.
 */
import { Nav, NavItem } from "@ce/ui";
import { Link, useRouterState } from "@tanstack/react-router";
import { useEffect, useId, useRef, type SyntheticEvent } from "react";
import { APP_ROUTES } from "@ce/core/app-routes";
import { navEntryOf, navGroups, type NavEntry } from "../../config/nav.ts";
import { useViewport } from "./viewport.ts";
import { t } from "../../messages/index.ts";
import { st } from "./messages.ts";
import { useNavCounts, type NavCount } from "./nav-counts.ts";
import { NavSearch } from "./nav-search.tsx";
import { PauseAllButton } from "./pause-all.tsx";
import { SettingsNav } from "./settings-nav.tsx";
import { UserMenu } from "./user-menu.tsx";
import { WorkspaceSwitcher } from "./workspace-switcher.tsx";

/** Where Connect an agent opens: its own settings screen (T-095). */
export const AGENT_PATH = APP_ROUTES.connectAgent;
/** The part of that screen on starting the agent by a schedule (CR-253). */
export const KEEP_RUNNING = "keep-running";

function firstSegment(pathname: string): string {
  return pathname.split("/")[1] ?? "";
}

/** The main sections, as nav items in their groups (CR-155). */
export function SectionLinks() {
  const current = useRouterState({ select: (state) => navEntryOf(state.location.pathname)?.id });
  const counts = useNavCounts();
  const headings = useId();
  return (
    <Nav label={t("nav.label")} className="ce-app-nav__groups">
      {navGroups.map(({ heading, entries }) => (
        <div
          key={heading ?? "day"}
          className="ce-nav ce-app-nav__group"
          {...(heading === null
            ? {}
            : { role: "group", "aria-labelledby": `${headings}-${heading}` })}
        >
          {heading === null ? null : (
            <p id={`${headings}-${heading}`} className="ce-app-nav__heading">
              <span className="ce-app-nav__heading-text">{t(heading)}</span>
            </p>
          )}
          {entries.map((entry) => (
            <SectionLink
              key={entry.id}
              entry={entry}
              current={entry.id === current}
              count={counts(entry.id)}
            />
          ))}
        </div>
      ))}
    </Nav>
  );
}

function SectionLink({
  entry,
  current,
  count,
}: {
  entry: NavEntry;
  current: boolean;
  count: NavCount;
}) {
  return (
    <>
      <NavItem asChild icon={entry.icon} label={t(entry.label)} current={current} {...count}>
        {entry.to === undefined ? (
          <Link to={APP_ROUTES.section} params={{ section: entry.id }} />
        ) : (
          // Exact, so the router marks no entry that navEntryOf does not.
          <Link to={entry.to} activeOptions={{ exact: true }} />
        )}
      </NavItem>
      {/* Where the open section may list its own views (the inbox's labels, CR-135). */}
      {current ? <div className="ce-app-nav__slot" data-nav-slot={entry.id} /> : null}
    </>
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
        <Link to={APP_ROUTES.settings} activeOptions={{ exact: true }} />
      </NavItem>
      {firstSegment(pathname) === "settings" && !agent && !rail ? <SettingsNav /> : null}
    </Nav>
  );
}

/**
 * Tells the rail's label where its item stands on the screen (CR-155): the
 * label shows beside a rail that may have scrolled (src/styles/shell.css).
 */
function placeRailLabel(event: SyntheticEvent<HTMLElement>): void {
  if (!(event.target instanceof Element)) return;
  const item = event.target.closest<HTMLElement>(".ce-nav-item, .ce-app-pause");
  if (item === null) return;
  const { top, height } = item.getBoundingClientRect();
  item.style.setProperty("--rail-label-top", `${String(top + height / 2)}px`);
}

/** Keeps the page's own item in view when the list of sections is longer than the window. */
function useCurrentInView() {
  const list = useRef<HTMLDivElement>(null);
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  useEffect(() => {
    const current = list.current?.querySelector('.ce-nav-item[aria-current="page"]');
    // jsdom has no scrollIntoView.
    if (typeof current?.scrollIntoView === "function") current.scrollIntoView({ block: "nearest" });
  }, [pathname]);
  return list;
}

export function AppNav({ onOpenCommand }: { onOpenCommand: () => void }) {
  const list = useCurrentInView();
  return (
    <div className="ce-app-nav" onPointerOver={placeRailLabel} onFocus={placeRailLabel}>
      <div className="ce-app-nav__top">
        <WorkspaceSwitcher />
        <NavSearch onOpen={onOpenCommand} />
      </div>
      <div className="ce-app-nav__scroll" ref={list}>
        <SectionLinks />
        <AccountLinks />
      </div>
      <div className="ce-app-nav__foot">
        <PauseAllButton />
        <UserMenu />
      </div>
    </div>
  );
}
