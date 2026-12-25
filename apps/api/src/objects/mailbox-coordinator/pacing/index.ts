/**
 * The coordinator's pacing (F-021, T-027): send slots under the daily cap,
 * the ramp and random spacing; the bounce pause; the catch-up sync every
 * CATCHUP_SYNC_MINUTES. `../index.ts` exposes them as the coordinator's
 * `reserveSlot`, `releaseSlot`, `recordBounce`, `pauseSends`, `resumeSends`,
 * `pacing`, `startSync` and `syncNow`.
 */
export { alarmWork, CoordinatorAlarm, nextAlarmAt, REFRESH_AT_KEY } from "./alarm.ts";
export { bounceWindow, type BounceWindow } from "./bounces.ts";
export {
  CATCH_UP_INTERVAL_MS,
  catchUpSyncs,
  createCatchUpSyncs,
  isCatchUpDue,
  type CatchUpAccessToken,
  type CatchUpRequest,
  type CatchUpSync,
  type CatchUpSyncs,
} from "./catch-up.ts";
export { cryptoRandom, Pacer, type PacerHost, type PacingStatus } from "./pacer.ts";
export {
  DEFAULT_PACING_POLICY,
  resolvePolicy,
  type PacingPolicy,
  type PacingPolicyInput,
} from "./policy.ts";
export type { Expected, QueueView } from "./forecast.ts";
export type {
  BounceInput,
  ForecastInput,
  PauseInput,
  ReleaseSlotInput,
  ReserveSlotInput,
  ResumeInput,
  StartSyncInput,
  SyncNowInput,
} from "./requests.ts";
export { PAUSE_REASONS, turnSchema, type PauseReason, type Turn } from "./state.ts";
export { dailyCapOn, type ReserveSlotAnswer, type SlotAnswer } from "./slots.ts";
