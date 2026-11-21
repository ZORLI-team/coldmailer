/**
 * The router (TanStack Router file routing, src/routes/) and what every
 * route can reach: React Query's client, the API client, where the
 * deployment stands and the session.
 */
import type { ApiClient } from "@ce/client";
import type { QueryClient } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { routeTree } from "../route-tree.gen.ts";
import type { Deployment } from "./deployment.ts";
import type { SessionStore } from "./session.ts";

export interface RouterContext {
  queryClient: QueryClient;
  api: ApiClient;
  deployment: Deployment;
  session: SessionStore;
}

export function createAppRouter(context: RouterContext) {
  return createRouter({
    routeTree,
    context,
    defaultPreload: "intent",
    defaultPreloadStaleTime: 0,
    scrollRestoration: true,
  });
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof createAppRouter>;
  }
}
