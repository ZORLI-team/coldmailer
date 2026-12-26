/**
 * The API did not confirm the last sign-out, so its cookie may still be in
 * this browser (CR-225). The sign-in page says so and offers to try again;
 * kept in memory, as `sign-in-failure.ts`.
 */
type Listener = () => void;

let failed = false;
const listeners = new Set<Listener>();

export const signOutFailure = {
  set: (value: boolean): void => {
    failed = value;
    for (const listener of listeners) listener();
  },
  current: (): boolean => failed,
  subscribe: (listener: Listener): (() => void) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
};
