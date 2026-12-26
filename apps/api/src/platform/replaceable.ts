/**
 * A value that production sets once and the Workers tests put their own in
 * place of: a clock, a `fetch`, a set of overrides (CR-228). `replace`
 * answers the previous value, so a test puts it back when it is done.
 */
export interface Replaceable<Value> {
  readonly get: () => Value;
  readonly replace: (next: Value) => Value;
}

export function replaceable<Value>(initial: Value): Replaceable<Value> {
  let current = initial;
  return {
    get: () => current,
    replace(next) {
      const previous = current;
      current = next;
      return previous;
    },
  };
}

/** The clock of one part of the API: now, in epoch milliseconds. */
export function replaceableClock(): {
  readonly now: () => number;
  readonly replace: (next: () => number) => () => number;
} {
  const clock = replaceable<() => number>(Date.now);
  return { now: () => clock.get()(), replace: clock.replace };
}
