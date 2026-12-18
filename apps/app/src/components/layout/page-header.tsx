/**
 * The page header every screen starts with (T-090, CR-114; board Patterns;
 * CR-123, UI-5): an optional link back to the list above, the title, one
 * line saying why the page exists, and the actions at the right (the one
 * primary action last). On a phone the actions go full width under the
 * title (src/styles/shell.css), the same on every screen.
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

/** A link back to the list, standing on its own line with a 44px target. */
export function BackLink({ children }: { children: ReactNode }) {
  return (
    <TextLink asChild standalone size="small">
      {children}
    </TextLink>
  );
}

export function PageHeader({ title, text, actions, back }: PageHeaderProps) {
  usePageTitle(title);
  return (
    <header className="ce-app-page-head">
      {back === undefined ? null : (
        <div className="ce-app-page-head__back">
          <BackLink>{back}</BackLink>
        </div>
      )}
      <div className="ce-app-page-head__text">
        <h1 className="ui-display">{title}</h1>
        {text === undefined ? null : <p className="ui-body ce-app-page-head__why">{text}</p>}
      </div>
      {actions === undefined ? null : <div className="ce-app-page-head__actions">{actions}</div>}
    </header>
  );
}
