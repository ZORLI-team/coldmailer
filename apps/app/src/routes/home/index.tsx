/**
 * `/home` is Home's section name (src/config/nav.ts, HOME_SECTION): it opens
 * `/`, where Home lives (T-092).
 */
import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/home/")({
  beforeLoad: () => {
    redirect({ to: "/", throw: true });
  },
});
