/**
 * The signed-in session, as the API knows it from its HttpOnly cookie
 * (F-011). Read once per page load, then kept until sign-in or sign-out
 * changes it. The route guard and BuildBase's provider both read it here.
 */
import { isApiError, type ApiClient, type Schemas } from "@ce/client";

type Session = Schemas.Session;

const SIGNED_OUT = 401;

export interface SessionStore {
  /** The session, or null when nobody is signed in; other failures throw. */
  get(): Promise<Session | null>;
  set(session: Session | null): void;
}

export function createSessionStore(api: ApiClient): SessionStore {
  let current: Promise<Session | null> | undefined;
  return {
    get() {
      current ??= api.call("readSession").then(
        (answer) => answer.session,
        (error: unknown) => {
          current = undefined;
          if (isApiError(error) && error.status === SIGNED_OUT) return null;
          throw error;
        },
      );
      return current;
    },
    set(session) {
      current = Promise.resolve(session);
    },
  };
}
