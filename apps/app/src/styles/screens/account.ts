/**
 * account.css, loaded with the screens that show the account section rather
 * than in the app's first stylesheet (CR-123, PERF-15), as the companies
 * and inbox screens load theirs.
 */
import "./account.css";

export function useAccountStyles(): boolean {
  return true;
}
