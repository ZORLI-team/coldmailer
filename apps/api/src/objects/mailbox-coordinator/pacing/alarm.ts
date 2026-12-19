/**
 * One Durable Object has one alarm, so the coordinator sets it to the
 * earlier of its two schedules: the next token refresh (`../schedule.ts`,
 * kept under REFRESH_AT_KEY) and the next catch-up sync (AC-F021-4). A
 * catch-up is not scheduled while the mailbox needs reconnecting or the
 * coordinator is stopped.
 */
import { retryDelayMs } from "../schedule.ts";
import type { PacingState } from "./state.ts";

/** The key of the next token refresh time in the object's storage. */
export const REFRESH_AT_KEY = "refresh_at";

/** When the alarm should fire, or null when nothing is scheduled. */
export function nextAlarmAt(
  refreshAt: number | null,
  pacing: PacingState | null,
  tokenEnded: boolean,
): number | null {
  const catchUpAt = pacing === null || pacing.stopped || tokenEnded ? null : pacing.catchUpAt;
  if (refreshAt === null) return catchUpAt;
  if (catchUpAt === null) return refreshAt;
  return Math.min(refreshAt, catchUpAt);
}

export interface AlarmWork {
  readonly refresh: boolean;
  readonly catchUp: boolean;
}

/**
 * What a firing alarm does at `now`: what is due. An alarm that finds
 * nothing due (fired early) refreshes, as the coordinator's alarm always has.
 */
export function alarmWork(
  refreshAt: number | null,
  pacing: PacingState | null,
  tokenEnded: boolean,
  now: number,
): AlarmWork {
  const catchUp =
    pacing !== null &&
    !pacing.stopped &&
    !tokenEnded &&
    pacing.catchUpAt !== null &&
    pacing.catchUpAt <= now;
  const refreshDue = refreshAt !== null && refreshAt <= now;
  return { refresh: refreshDue || !catchUp, catchUp };
}

/** The coordinator's alarm over its storage: the stored refresh time and both schedules. */
export class CoordinatorAlarm {
  readonly #storage: DurableObjectStorage;
  readonly #pacing: () => Promise<PacingState | null>;
  readonly #tokenEnded: () => Promise<boolean>;

  constructor(
    storage: DurableObjectStorage,
    pacing: () => Promise<PacingState | null>,
    tokenEnded: () => Promise<boolean>,
  ) {
    this.#storage = storage;
    this.#pacing = pacing;
    this.#tokenEnded = tokenEnded;
  }

  /** The next token refresh; an object saved before T-027 kept it as its alarm. */
  async refreshAt(): Promise<number | null> {
    const stored = await this.#storage.get<number | null>(REFRESH_AT_KEY);
    return stored === undefined ? await this.#storage.getAlarm() : stored;
  }

  async setRefreshAt(at: number | null): Promise<void> {
    await this.#storage.put(REFRESH_AT_KEY, at);
    await this.arm();
  }

  /** Sets the alarm to the next refresh or catch-up, whichever comes first. */
  async arm(): Promise<void> {
    const at = nextAlarmAt(await this.refreshAt(), await this.#pacing(), await this.#tokenEnded());
    if (at === null) await this.#storage.deleteAlarm();
    else await this.#storage.setAlarm(at);
  }

  /**
   * Runs a firing alarm's work. When it throws (a database or vault error),
   * the alarm is set again after the first of RETRY_DELAYS_SECONDS instead of
   * being lost once the runtime's own retries run out. A refresh that threw
   * has logged its error.
   */
  async retryOnError(now: number, run: () => Promise<void>): Promise<void> {
    try {
      await run();
    } catch {
      await this.#storage.setAlarm(now + retryDelayMs(1));
    }
  }

  async work(now: number): Promise<AlarmWork> {
    return alarmWork(await this.refreshAt(), await this.#pacing(), await this.#tokenEnded(), now);
  }
}
