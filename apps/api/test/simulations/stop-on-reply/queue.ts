/**
 * The simulation's timeline: events in time order. Events due at the same
 * millisecond come out in a seeded random order, so a reply and a check due
 * together are tried both ways round across a run.
 */
import type { Random } from "./random.ts";

interface Entry<T> {
  readonly at: number;
  readonly tie: number;
  readonly seq: number;
  readonly event: T;
}

export interface Timeline<T> {
  /** Adds `event` due at `at` (ms since the epoch). */
  push(at: number, event: T): void;
  /** The earliest event and its time, or null when none is left. */
  pop(): { at: number; event: T } | null;
  readonly size: number;
}

function before<T>(a: Entry<T>, b: Entry<T>): boolean {
  if (a.at !== b.at) return a.at < b.at;
  if (a.tie !== b.tie) return a.tie < b.tie;
  return a.seq < b.seq;
}

/** A binary heap ordered by time, then by a seeded random tie-break. */
export function timeline<T>(random: Random): Timeline<T> {
  const heap: Entry<T>[] = [];
  let seq = 0;
  const swap = (i: number, j: number) => {
    const a = heap[i];
    const b = heap[j];
    if (a === undefined || b === undefined) return;
    heap[i] = b;
    heap[j] = a;
  };
  const at = (i: number): Entry<T> | undefined => heap[i];
  return {
    push(time, event) {
      heap.push({ at: time, tie: random.next(), seq: seq++, event });
      let i = heap.length - 1;
      for (;;) {
        const parent = Math.floor((i - 1) / 2);
        const child = at(i);
        const up = at(parent);
        if (i === 0 || child === undefined || up === undefined || !before(child, up)) break;
        swap(i, parent);
        i = parent;
      }
    },
    pop() {
      const top = heap[0];
      if (top === undefined) return null;
      const last = heap.pop();
      if (last !== undefined && heap.length > 0) {
        heap[0] = last;
        let i = 0;
        for (;;) {
          let smallest = i;
          for (const child of [2 * i + 1, 2 * i + 2]) {
            const c = at(child);
            const s = at(smallest);
            if (c !== undefined && s !== undefined && before(c, s)) smallest = child;
          }
          if (smallest === i) break;
          swap(i, smallest);
          i = smallest;
        }
      }
      return { at: top.at, event: top.event };
    },
    get size() {
      return heap.length;
    },
  };
}
