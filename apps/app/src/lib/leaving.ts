/**
 * Asking before something other than a link leaves a page with changes not
 * saved (CR-225): switching workspace. An open editor's UnsavedGuard answers
 * while it has such changes; without one, leaving is free.
 */
type Ask = () => Promise<boolean>;

const asked: Ask[] = [];

/** `ask` answers from now on; returns what stops it. */
export function askBeforeLeaving(ask: Ask): () => void {
  asked.push(ask);
  return () => {
    asked.splice(asked.indexOf(ask), 1);
  };
}

/** Whether the page may be left: true, or what the person chose. */
export function mayLeave(): Promise<boolean> {
  return asked.at(-1)?.() ?? Promise.resolve(true);
}
