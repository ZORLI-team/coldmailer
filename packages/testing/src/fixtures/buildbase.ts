/**
 * Fixed, fake identifiers and secrets for the fake BuildBase. None of these
 * is a real credential; they only open the in-memory fake.
 */
export const FAKE_ORG_ID = "0123456789abcdef01234567";
export const FAKE_CLIENT_ID = "fake-client-id";
export const FAKE_CLIENT_SECRET = "fake-client-secret";
export const FAKE_API_SECRET = "fake-api-secret";
/** The org API token (`<orgId>:<secret>`) the fake accepts as the Bearer on server routes (and, assumed, `/api/v1/public` routes). */
export const FAKE_API_TOKEN = `${FAKE_ORG_ID}:${FAKE_API_SECRET}`;
export const FAKE_WEBHOOK_SECRET = "fake-webhook-secret";

/** Unused since BuildBase was found to have no service-session exchange (CR-009); kept for callers. */
export const FAKE_SERVICE_SESSION_SECONDS = 3600;
/** How long an unsettled credit hold lives when the reserve names no ttlSeconds (the SDK's documented default). */
export const FAKE_HOLD_DEFAULT_SECONDS = 900;
/** The credits a seeded workspace starts with. */
export const FAKE_STARTING_CREDITS = 1000;
/** Fake timestamps start here, so tests read the same dates on every run. */
export const FAKE_EPOCH = Date.UTC(2026, 0, 1);

/** Local ports `pnpm dev` serves the fakes on (override with the variables in docs). */
export const FAKE_BUILDBASE_PORT = 8790;
export const FAKE_MODELS_PORT = 8791;
