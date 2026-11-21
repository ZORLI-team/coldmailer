/**
 * `/setup`: the first-run setup wizard (F-009, T-091), open before setup and
 * to instance admins after. Loaded only when opened, with its own words.
 */
import { createFileRoute } from "@tanstack/react-router";
import { SetupWizard } from "./wizard/components/setup-wizard.tsx";

export const Route = createFileRoute("/setup/")({
  component: SetupRoute,
});

function SetupRoute() {
  const { deployment } = Route.useRouteContext();
  return <SetupWizard deployment={deployment} />;
}
