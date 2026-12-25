/**
 * The page header every screen starts with (T-090, CR-114; board Patterns;
 * CR-123, UI-5): an optional link back to the list above, the title, one
 * line saying why the page exists, and the actions at the right (the one
 * primary action last). On a tablet and a desktop the title and its actions
 * stay at the top while the page scrolls, and the sentence scrolls away
 * (CR-205). On a phone the actions go full width under the title, the same
 * on every screen (src/styles/page.css).
 */
import { TextLink } from "@ce/ui";
import type { ReactNode } from "react";
import { usePageTitle } from "../../lib/page-title.ts";

export interface PageHeaderProps {
  title: ReactNode;
  /** One sentence: what this page is for. */
  text?: ReactNode;
  actions?: ReactNode;
  /** A router link back to where this page sits, such as "Back to offers". */
  back?: ReactNode;
}

/** A link back to the list, standing beside the title, or above it on a phone. */
export function BackLink({ children }: { children: ReactNode }) {
  return (
    <TextLink asChild standalone size="small">
      {children}
    </TextLink>
  );
}

/**
 * Tells the page how tall its title bar is (CR-205): what sticks under it,
 * and where a link's target lands, start below it (src/styles/page.css).
 */
function measured(bar: HTMLElement | null) {
  // jsdom has no ResizeObserver.
  if (bar === null || typeof ResizeObserver === "undefined") return undefined;
  const root = document.documentElement;
  const observer = new ResizeObserver(() => {
    root.style.setProperty("--page-bar", `${String(bar.offsetHeight)}px`);
  });
  observer.observe(bar);
  return () => {
    observer.disconnect();
    root.style.removeProperty("--page-bar");
  };
}

export function PageHeader({ title, text, actions, back }: PageHeaderProps) {
  usePageTitle(title);
  return (
    <>
      <header className="ce-app-page-head" ref={measured}>
        <div className="ce-app-page-head__text">
          {back === undefined ? null : (
            <div className="ce-app-page-head__back">
              <BackLink>{back}</BackLink>
            </div>
          )}
          <h1 className="ui-display">{title}</h1>
        </div>
        {actions === undefined ? null : <div className="ce-app-page-head__actions">{actions}</div>}
      </header>
      {text === undefined ? null : <p className="ce-app-page-why">{text}</p>}
    </>
  );
}
