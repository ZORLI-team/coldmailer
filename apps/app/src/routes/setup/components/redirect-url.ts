import { SIGN_IN_PATH } from "../../../config/public-paths.ts";

/** The address BuildBase sends people back to: this app's own sign-in page. */
export function redirectUrl(): string {
  return `${window.location.origin}${SIGN_IN_PATH}`;
}
