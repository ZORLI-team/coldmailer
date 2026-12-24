/**
 * Settings' own pages, listed under Settings in the navigation while a
 * settings screen is open (CR-135), the way Linear lists its settings. The
 * overview keeps the account and workspace screens BuildBase owns; the
 * deployment is listed for instance admins only, as on the overview.
 */
import { useReadSession } from "@ce/client";
import { Link, useRouterState } from "@tanstack/react-router";
import { st, type ShellKey } from "./messages.ts";

type SettingsPath =
  | "/settings"
  | "/settings/provider-apps"
  | "/settings/tracking-domains"
  | "/settings/booking"
  | "/settings/contact-finding"
  | "/settings/attributes"
  | "/settings/task-types"
  | "/settings/task-rules"
  | "/settings/developers"
  | "/settings/models"
  | "/settings/deployment";

const PAGES: readonly { to: SettingsPath; label: ShellKey; admin?: boolean }[] = [
  { to: "/settings", label: "settingsNav.overview" },
  { to: "/settings/provider-apps", label: "settingsNav.providerApps" },
  { to: "/settings/tracking-domains", label: "settingsNav.trackingDomains" },
  { to: "/settings/booking", label: "settingsNav.booking" },
  { to: "/settings/contact-finding", label: "settingsNav.contactFinding" },
  { to: "/settings/attributes", label: "settingsNav.attributes" },
  { to: "/settings/task-types", label: "settingsNav.taskTypes" },
  { to: "/settings/task-rules", label: "settingsNav.taskRules" },
  { to: "/settings/developers", label: "settingsNav.developers" },
  { to: "/settings/models", label: "settingsNav.models" },
  { to: "/settings/deployment", label: "settingsNav.deployment", admin: true },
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
                current && (page.to !== "/settings" || pathname === "/settings")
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
