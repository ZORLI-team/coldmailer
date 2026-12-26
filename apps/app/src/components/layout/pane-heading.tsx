/**
 * The heading of the pane beside a list (a thread, a review item). On a phone
 * the pane stands alone and hides the list with the page's own heading, so
 * there it is the page's first heading (CR-227).
 */
import type { ReactNode } from "react";
import { useViewport } from "./viewport.ts";

export function PaneHeading({ children }: { children: ReactNode }) {
  const Heading = useViewport() === "phone" ? "h1" : "h2";
  return <Heading className="ui-title">{children}</Heading>;
}
