/**
 * `/setup`: the first-run setup wizard (F-009, T-091), open before setup and
 * to instance admins after, and `?recover=1` for SETUP_TOKEN recovery.
 * Loaded only when opened, with its own words.
 */
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { RecoverPage } from "./wizard/components/recover-page.tsx";
import { SetupWizard } from "./wizard/components/setup-wizard.tsx";

/** `?recover=1`: break-glass with SETUP_TOKEN when nobody can sign in (CR-117). */
const searchSchema = z.object({ recover: z.coerce.string().optional() });

export const Route = createFileRoute("/setup/")({
  validateSearch: searchSchema,
  component: SetupRoute,
});

function SetupRoute() {
  const { deployment } = Route.useRouteContext();
  const { recover } = Route.useSearch();
  if (recover !== undefined && deployment.status === "ready") return <RecoverPage />;
  return <SetupWizard deployment={deployment} />;
}
