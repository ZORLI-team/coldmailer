/** `/setup`: first-run setup (F-009), open before setup and to instance admins after. */
import { createFileRoute } from "@tanstack/react-router";
import { SetupScreen } from "./components/setup-screen.tsx";

export const Route = createFileRoute("/setup/")({
  component: SetupRoute,
});

function SetupRoute() {
  const { deployment } = Route.useRouteContext();
  return <SetupScreen deployment={deployment} />;
}
