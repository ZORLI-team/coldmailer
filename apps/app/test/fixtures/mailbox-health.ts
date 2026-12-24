// The Mailboxes screen's health answers, as `GET /v1/mailboxes/health` gives
// them: a healthy shared Google mailbox, changed by what each test overrides.

export function sending(overrides: Record<string, unknown> = {}) {
  return {
    paused: false,
    pauseReason: null,
    pausedAt: null,
    slotsToday: 18,
    dailyCap: 30,
    warmedCap: 30,
    rampStepPerDay: 2,
    warming: false,
    bounces: { sent: 240, bounced: 1, rate: 1 / 240 },
    refused: 0,
    complaints: 0,
    pauseRate: 0.03,
    pauseMin: 3,
    ownLimits: { pauseRate: null, pauseMin: null },
    domain: "passing",
    ...overrides,
  };
}

export function mailbox(overrides: Record<string, unknown> = {}) {
  return {
    id: "mbx_01JD0000000000000000000001",
    address: "sam@trybrightside.example",
    displayName: "Sam Patel",
    provider: "google",
    visibility: "shared",
    mine: true,
    access: "full",
    status: "connected",
    sending: sending(),
    reading: { lastReadAt: Date.UTC(2026, 10, 5, 9, 40), failingSince: null, errorCode: null },
    ...overrides,
  };
}
