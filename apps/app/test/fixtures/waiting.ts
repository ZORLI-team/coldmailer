/** Emails waiting to be sent, as the API answers them (CR-202). Fake people. */
import { API } from "./fake-api.ts";

export const WAITING = `GET ${API}/v1/send-queue`;

export function waitingEmail(overrides: Record<string, unknown> = {}) {
  return {
    enrollmentId: "enr_01JD0000000000000000000001",
    sequenceId: "seq_01JD0000000000000000000001",
    campaignId: "cmp_01JD0000000000000000000001",
    campaignName: "Studios in Texas",
    name: "Tom Becker",
    email: "tom@harborandpine.example",
    timeZone: "UTC",
    mailboxId: "mbx_01JD0000000000000000000001",
    mailboxAddress: "founder@example.com",
    step: 1,
    waitsFor: "daily_cap",
    expectedAt: Date.UTC(2026, 10, 17, 8, 7),
    ...overrides,
  };
}
