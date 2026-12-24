/**
 * A long screen's parts as tabs (CR-153): each tab is a link with its own
 * address (`?tab=`), so it can be shared, opened from elsewhere and gone
 * back from. A link to a place inside a part (`#calibration`) opens the tab
 * that holds it. Every part stays drawn while another shows, so nothing
 * typed is lost by looking at the next one.
 */
import { Link, useRouterState } from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";
import { cn } from "@ce/ui";
import "../../styles/screens/screen-tabs.css";

/** Every tab a screen has, so a link to one is checked. */
export type ScreenTabId =
  | "progress"
  | "emails"
  | "contacts"
  | "settings"
  | "calibrate"
  | "fits"
  | "signals"
  | "versions"
  | "list"
  | "agents";

export interface ScreenTab<Id extends ScreenTabId> {
  readonly id: Id;
  readonly label: string;
  /** The ids of places inside it that other screens link to. */
  readonly places?: readonly string[];
}

/** `?tab=` as one of the screen's tabs, or none. */
export function tabSearch<Id extends ScreenTabId>(ids: readonly Id[]) {
  return (search: Record<string, unknown>): { tab?: Id } => {
    const tab = ids.find((id) => id === search["tab"]);
    return tab === undefined ? {} : { tab };
  };
}

/** The tab that shows: the one asked for, the one holding the linked place, or the first. */
export function useOpenTab<Id extends ScreenTabId>(
  tabs: readonly [ScreenTab<Id>, ...ScreenTab<Id>[]],
  asked: Id | undefined,
): Id {
  const hash = useRouterState({ select: (state) => state.location.hash });
  const held = hash === "" ? undefined : tabs.find((tab) => tab.places?.includes(hash));
  const open = (held ?? tabs.find((tab) => tab.id === asked) ?? tabs[0]).id;
  useEffect(() => {
    if (held !== undefined) document.getElementById(hash)?.scrollIntoView();
  }, [hash, held]);
  return open;
}

export function ScreenTabs<Id extends ScreenTabId>({
  label,
  tabs,
  open,
}: {
  label: string;
  tabs: readonly ScreenTab<Id>[];
  open: Id;
}) {
  return (
    <nav aria-label={label} className="ce-tabs">
      {tabs.map((tab) => (
        <Link
          key={tab.id}
          to="."
          search={{ tab: tab.id }}
          hash=""
          resetScroll={false}
          activeOptions={{ exact: true, includeSearch: true, includeHash: true }}
          className="ce-tab"
          aria-current={tab.id === open ? "page" : undefined}
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}

/** One tab's part of the screen, hidden while another tab shows. */
export function ScreenPart({
  shown,
  className,
  children,
}: {
  shown: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={cn("ce-screen-part", className)} hidden={!shown}>
      {children}
    </div>
  );
}
