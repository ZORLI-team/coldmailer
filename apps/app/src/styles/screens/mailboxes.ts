/**
 * mailboxes.css, loaded with the screens that call `useMailboxesStyles` rather than in
 * the app's first stylesheet (CR-123, PERF-15): a route file's own CSS
 * import stays in the eagerly loaded route tree, while this module goes into
 * the screen's lazily loaded chunk, and Vite loads its CSS with it.
 */
import "./mailboxes.css";

export function useMailboxesStyles(): boolean {
  return true;
}
