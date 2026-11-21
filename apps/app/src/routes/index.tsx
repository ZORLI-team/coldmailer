/** `/` opens the inbox, the first place in the navigation. */
import { createFileRoute, redirect } from "@tanstack/react-router";
import { HOME_SECTION } from "../config/public-paths.ts";

export const Route = createFileRoute("/")({
  beforeLoad: () => {
    redirect({ to: "/$section", params: { section: HOME_SECTION }, throw: true });
  },
});
