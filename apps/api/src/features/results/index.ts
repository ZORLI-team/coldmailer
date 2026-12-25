/**
 * Results (F-043): reply and positive-reply rates by persona, angle,
 * subject line, step, mailbox and model, hard bounces beside them, and the share of drafts sent without edits, counted
 * from events by the handlers below into `result_counts` (never from open
 * tracking, AC-F043-1, AC-F043-2), each group linking to its threads
 * (AC-F043-3); and each sending domain's daily volume, warned at
 * DOMAIN_WARN_DAILY_VOLUME (CR-046).
 */
export { angleCounter, enrollmentRecorder, RESULT_HANDLERS } from "./enrollment-handlers.ts";
export { bounceCounter } from "./bounce-handler.ts";
export { resultRoutes, setResultsClock } from "./http/index.ts";
export { meetingCounter, meetingUncounter } from "./meeting-handlers.ts";
export { replyCounter, unsubscribeCounter } from "./reply-handlers.ts";
export { sendCounter } from "./send-handler.ts";
export { reasonLines } from "./why-now.ts";
