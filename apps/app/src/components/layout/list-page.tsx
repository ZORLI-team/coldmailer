/**
 * A page that is one long list (CR-205). On a tablet and a desktop the page
 * fills the window and only the table, board or timeline scrolls: the title, the filters and
 * the column names stay in place, and "Show more" is under the last row
 * (CR-237). On a phone the page scrolls
 * and its row of filters stays under the top bar. The layout is in
 * src/styles/page.css.
 */
import { cn } from "@ce/ui";
import type { ReactNode } from "react";

export interface ListPageProps {
  className?: string;
  /** False for a view of the page that is as long as it is, such as a plain list. */
  fill?: boolean;
  children: ReactNode;
}

export function ListPage({ className, fill = true, children }: ListPageProps) {
  return <div className={cn("ce-app-page", fill && "ce-app-list-page", className)}>{children}</div>;
}

/** The filters over the list and its search, in one row where they fit. */
export function ListToolbar({ children }: { children: ReactNode }) {
  return <div className="ce-app-toolbar">{children}</div>;
}
