/**
 * BuildBase's React provider (decision D-002): hosted sign-in, workspaces and
 * the pre-built account screens. Sign-in is completed by the API, which keeps
 * the session in an HttpOnly cookie (D-012); the provider gets the session id
 * from the API to call BuildBase itself (docs/spikes/sdk-on-workers.md, gap 4).
 */
import "@buildbase/sdk/css";
import { isApiError, type ApiClient } from "@ce/client";
import { ApiVersion, SaaSOSProvider } from "@buildbase/sdk/react";
import { lazy, Suspense, useEffect, useMemo, type ReactNode } from "react";
import { installBuildBaseTheme } from "../../lib/buildbase-theme.ts";
import type { BuildBasePublic } from "../../lib/deployment.ts";
import { mayLeave } from "../../lib/leaving.ts";
import { SIGNED_OUT_CODE } from "../../lib/reauth.ts";
import type { SessionStore } from "../../lib/session.ts";
import { signInFailure } from "../../lib/sign-in-failure.ts";
import { signOutFailure } from "../../lib/sign-out-failure.ts";
import { SIGN_IN_PATH } from "../../config/public-paths.ts";
import { LoadingScreen } from "./loading-screen.tsx";
import { WorkspaceSync } from "./workspace-sync.tsx";

/** Without its file the app still works: a sensitive action then says that it needs a new sign-in. */
const ReauthOnRequest = lazy(() => import("./reauth.tsx").catch(() => ({ default: () => null })));

export interface BuildBaseProviderProps {
  buildbase: BuildBasePublic;
  api: ApiClient;
  session: SessionStore;
  children: ReactNode;
}

export function BuildBaseProvider({ buildbase, api, session, children }: BuildBaseProviderProps) {
  useEffect(() => {
    installBuildBaseTheme();
  }, []);
  const auth = useMemo(
    () => ({
      clientId: buildbase.clientId,
      redirectUrl: `${window.location.origin}${SIGN_IN_PATH}`,
      callbacks: {
        getSession: async () => (await session.get())?.sessionId ?? null,
        handleAuthentication: async (code: string) => {
          // A refused code or client is shown on the sign-in page, never retried by
          // itself: a stale client secret would otherwise loop through BuildBase (CR-117).
          const answer = await api
            .call("verifySignIn", { body: { code } })
            .catch((error: unknown) => {
              signInFailure.record(error);
              throw error;
            });
          signInFailure.clear();
          session.set(answer.session);
          return { sessionId: answer.session.sessionId };
        },
        onSignOut: async () => {
          signOutFailure.set(false);
          try {
            await api.call("signOut");
          } catch (error) {
            // Signed out already is what was asked; otherwise the sign-in page tells (CR-225).
            signOutFailure.set(!isApiError(error, SIGNED_OUT_CODE));
            throw error;
          } finally {
            session.set(null);
          }
        },
        // Before a switch: a page with changes not saved asks, and a refusal stops it (CR-225).
        onWorkspaceChange: async () => {
          if (!(await mayLeave())) throw new Error("the workspace switch was cancelled");
        },
      },
    }),
    [api, session, buildbase.clientId],
  );
  return (
    <SaaSOSProvider
      serverUrl={buildbase.serverUrl}
      version={ApiVersion.V1}
      orgId={buildbase.orgId}
      locale="en"
      auth={auth}
      loadingComponent={<LoadingScreen />}
    >
      <WorkspaceSync />
      <Suspense fallback={null}>
        <ReauthOnRequest />
      </Suspense>
      {children}
    </SaaSOSProvider>
  );
}
