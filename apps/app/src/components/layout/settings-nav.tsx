/**
 * Settings' own pages, listed under Settings in the navigation while a
 * settings screen is open (CR-135), the way Linear lists its settings. The
 * overview keeps the account and workspace screens BuildBase owns; the
 * deployment is listed for instance admins only, as on the overview.
 */
import { useReadSession } from "@ce/client";
import { Link, useRouterState } from "@tanstack/react-router";
import { APP_ROUTES } from "@ce/core/app-routes";
import { st, type ShellKey } from "./messages.ts";

type SettingsPath =
  | "/settings"
  | "/settings/provider-apps"
  | "/settings/tracking-domains"
  | "/settings/booking"
  | "/settings/contact-finding"
  | "/settings/auto-approval"
  | "/settings/attributes"
  | "/settings/goals"
  | "/settings/task-types"
  | "/settings/task-rules"
  | "/settings/developers"
  | "/settings/deployment";

const PAGES: readonly { to: SettingsPath; label: ShellKey; admin?: boolean }[] = [
  { to: APP_ROUTES.settings, label: "settingsNav.overview" },
  { to: APP_ROUTES.providerApps, label: "settingsNav.providerApps" },
  { to: APP_ROUTES.trackingDomains, label: "settingsNav.trackingDomains" },
  { to: APP_ROUTES.booking, label: "settingsNav.booking" },
  { to: APP_ROUTES.contactFinding, label: "settingsNav.contactFinding" },
  { to: APP_ROUTES.autoApproval, label: "settingsNav.autoApproval" },
  { to: APP_ROUTES.attributes, label: "settingsNav.attributes" },
  { to: APP_ROUTES.goals, label: "settingsNav.goals" },
  { to: APP_ROUTES.taskTypes, label: "settingsNav.taskTypes" },
  { to: APP_ROUTES.taskRules, label: "settingsNav.taskRules" },
  { to: APP_ROUTES.developers, label: "settingsNav.developers" },
  { to: APP_ROUTES.deployment, label: "settingsNav.deployment", admin: true },
];

export function SettingsNav() {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const session = useReadSession();
  const admin = session.data?.session.instanceAdmin === true;
  return (
    <nav aria-label={st("settingsNav.label")} className="ce-app-subnav">
      <div className="ce-app-subnav__group">
        {PAGES.filter((page) => admin || page.admin !== true).map((page) => {
          const current = pathname === page.to || pathname.startsWith(`${page.to}/`);
          return (
            <Link
              key={page.to}
              to={page.to}
              // Exact, or the router marks Overview as current on every settings page.
              activeOptions={{ exact: true }}
              className="ce-app-subnav__item"
              aria-current={
                current && (page.to !== APP_ROUTES.settings || pathname === APP_ROUTES.settings)
                  ? "page"
                  : undefined
              }
            >
              <span className="ce-app-subnav__label">{st(page.label)}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
