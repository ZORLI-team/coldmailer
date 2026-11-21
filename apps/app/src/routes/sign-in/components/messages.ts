/**
 * The sign-in page's words for a sign-in that did not finish (CR-117). They
 * load with the sign-in page's chunk, as the setup wizard's do, to keep them
 * out of messages/en.json and every screen's initial JavaScript.
 */
import words from "./messages.json";

export type SignInKey = keyof typeof words;

export function st(key: SignInKey): string {
  return words[key];
}
