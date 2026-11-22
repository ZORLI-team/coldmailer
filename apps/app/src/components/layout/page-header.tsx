/**
 * The page header every screen starts with (T-090, CR-114; board Patterns):
 * the title, one line saying why the page exists, and the actions at the
 * right (the one primary action last). On a phone the actions go full width
 * under the title (src/styles/shell.css).
 */
import type { ReactNode } from "react";

export interface PageHeaderProps {
  title: ReactNode;
  /** One sentence: what this page is for. */
  text?: ReactNode;
  actions?: ReactNode;
}

export function PageHeader({ title, text, actions }: PageHeaderProps) {
  return (
    <header className="ce-app-page-head">
      <div className="ce-app-page-head__text">
        <h1 className="ui-display">{title}</h1>
        {text === undefined ? null : <p className="ui-body ce-app-page-head__why">{text}</p>}
      </div>
      {actions === undefined ? null : <div className="ce-app-page-head__actions">{actions}</div>}
    </header>
  );
}
