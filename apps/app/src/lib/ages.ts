/** Times with how long ago they were (CR-238), for words a component writes; they go on counting. */
import { formatAgeOrDate, formatMomentAge } from "./format.ts";
import { useNow } from "./now.ts";

export interface Ages {
  /** "5 Nov, 9:42 (2 hours ago)": where the exact time matters too. */
  readonly moment: (at: number | string) => string;
  /** "2 hours ago", then the date from a week on: where the age is enough. */
  readonly age: (at: number | string) => string;
}

export function useAges(): Ages {
  const now = useNow();
  return {
    moment: (at) => formatMomentAge(at, now),
    age: (at) => formatAgeOrDate(at, now),
  };
}
