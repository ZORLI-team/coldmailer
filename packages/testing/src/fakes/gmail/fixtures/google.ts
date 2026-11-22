/**
 * Fixed values of the fake Google: a fake OAuth client, the scopes a mail
 * adapter asks for, and the lifetimes Google documents for its tokens,
 * codes, watches and push tokens. None is a real credential.
 */

/** A fake OAuth client the fake knows from the start. */
export const FAKE_GOOGLE_CLIENT = Object.freeze({
  clientId: "fake-google-client.apps.googleusercontent.com",
  clientSecret: "fake-google-client-secret",
});
export const FAKE_GMAIL_SCOPES = Object.freeze([
  "https://www.googleapis.com/auth/gmail.modify",
  "openid",
  "email",
]);
/** The service account a fake Pub/Sub push subscription signs its tokens as. */
export const FAKE_PUBSUB_SERVICE_ACCOUNT = "gmail-push@fake-project.iam.gserviceaccount.com";

/** Google's access tokens live an hour (it answers expires_in 3599). */
export const FAKE_GOOGLE_ACCESS_TOKEN_SECONDS = 3599;
/** Authorization codes are good for a few minutes. */
export const FAKE_GOOGLE_CODE_SECONDS = 600;
/** A Gmail watch lasts seven days. */
export const FAKE_GMAIL_WATCH_DAYS = 7;
/** Pub/Sub push tokens live an hour. */
export const FAKE_PUBSUB_TOKEN_SECONDS = 3600;
