import { createFileRoute } from "@tanstack/react-router";
import { MaintenanceScreen } from "../../components/errors/error-screens.tsx";

export const Route = createFileRoute("/(errors)/503")({
  component: () => <MaintenanceScreen />,
});
