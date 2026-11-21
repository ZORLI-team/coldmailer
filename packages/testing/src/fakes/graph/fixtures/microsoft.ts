/**
 * Fixed values of the fake Microsoft: a fake app registration, the scopes a
 * mail adapter asks for, and the lifetimes Microsoft documents for its
 * tokens, codes and Outlook mail subscriptions. None is a real credential.
 */

/** A fake app registration the fake knows from the start. */
export const FAKE_MICROSOFT_CLIENT = Object.freeze({
  clientId: "00000000-0000-4000-8000-00000000fa4e",
  clientSecret: "fake-microsoft-client-secret",
});
/** The tenant of the fake's work accounts. */
export const FAKE_MICROSOFT_TENANT = "11111111-2222-4333-8444-555555555555";
export const FAKE_GRAPH_SCOPES = Object.freeze([
  "https://graph.microsoft.com/Mail.Read",
  "https://graph.microsoft.com/Mail.Send",
  "https://graph.microsoft.com/User.Read",
  "offline_access",
]);

/** Microsoft's access tokens live about an hour. */
export const FAKE_MICROSOFT_ACCESS_TOKEN_SECONDS = 3599;
/** Authorization codes are good for a few minutes. */
export const FAKE_MICROSOFT_CODE_SECONDS = 600;
/** The longest an Outlook message subscription may live: 4230 minutes (under three days). */
export const FAKE_GRAPH_SUBSCRIPTION_MAX_MINUTES = 4230;
/** A delta page holds this many messages unless `Prefer: odata.maxpagesize` asks for fewer. */
export const FAKE_GRAPH_PAGE_SIZE = 10;
