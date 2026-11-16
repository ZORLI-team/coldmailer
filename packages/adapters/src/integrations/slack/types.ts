/**
 * What a notifier adapter is (docs/ARCHITECTURE.md, Adapters): something
 * that posts a short notice to a place a workspace chose, such as a Slack
 * channel through an incoming webhook. The registry's `notifier` kind builds
 * these. A notice is plain text the API wrote; anything a prospect wrote in
 * it is escaped by the adapter before it is posted.
 */

/** A notice: a title, one line of text, and an optional link into the app. */
export interface Notice {
  readonly title: string;
  readonly text: string;
  /** An absolute https URL, or null. */
  readonly link: string | null;
}

export interface NotifierAdapter {
  /** Posts the notice; throws an AppError with a stable code when it cannot. */
  post(notice: Notice): Promise<void>;
}

export interface NotifierAdapterContext<Config = unknown> {
  /** The adapter's settings, parsed with its manifest's config schema. */
  readonly config: Config;
  /** The destination the user entered, read from the vault (a secret). */
  readonly destination: string;
  /** HTTP; tests pass a fake's. */
  readonly fetch: typeof fetch;
}
