/**
 * The mailboxes' random send spacing, drawn from the run's seed (CR-079).
 * With the platform's random source it moved every later step, reply and
 * triage time, so one seed gave a different run each time.
 */
import {
  coordinatorOverrides,
  setCoordinatorOverrides,
} from "../../../src/objects/mailbox-coordinator/overrides.ts";
import { seededRandom, type Random } from "./random.ts";

/** The largest seed drawn for the spacing stream. */
const SPACING_SEEDS = 2 ** 32 - 1;

/** Runs `work` with every coordinator's spacing on a stream seeded from `random`. */
export async function withSeededSpacing<T>(random: Random, work: () => Promise<T>): Promise<T> {
  const spacing = seededRandom(random.int(0, SPACING_SEEDS));
  const previous = setCoordinatorOverrides({
    ...coordinatorOverrides(),
    random: () => spacing.next(),
  });
  try {
    return await work();
  } finally {
    setCoordinatorOverrides(previous);
  }
}
