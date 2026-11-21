/**
 * The root route: guards every navigation (src/lib/guard.ts), then shows
 * public pages on their own and everything else inside the app shell.
 */
import { TooltipProvider, Toaster } from "@ce/ui";
import { createRootRouteWithContext, Outlet, useRouterState } from "@tanstack/react-router";
import { lazy, Suspense } from "react";
import { LoadingScreen } from "../components/app/loading-screen.tsx";
import { PublicLayout } from "../components/layout/public-layout.tsx";
import { GeneralErrorScreen, NotFoundScreen } from "../components/errors/error-screens.tsx";
import { isPublicPath } from "../config/public-paths.ts";
import { guardRoute } from "../lib/guard.ts";
import type { RouterContext } from "../lib/router.ts";
import { t } from "../messages/index.ts";

/** The shell uses BuildBase's SDK, so it loads with it, after start-up. */
const AppShell = lazy(() =>
  import("../components/layout/app-shell.tsx").then((module) => ({ default: module.AppShell })),
);

function RootLayout() {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  return (
    <TooltipProvider>
      {isPublicPath(pathname) ? (
        <PublicLayout>
          <Outlet />
        </PublicLayout>
      ) : (
        <Suspense fallback={<LoadingScreen />}>
          <AppShell>
            <Outlet />
          </AppShell>
        </Suspense>
      )}
      <Toaster label={t("app.notifications")} />
    </TooltipProvider>
  );
}

export const Route = createRootRouteWithContext<RouterContext>()({
  beforeLoad: ({ context, location }) => guardRoute(context, location),
  component: RootLayout,
  notFoundComponent: NotFoundScreen,
  errorComponent: GeneralErrorScreen,
});
