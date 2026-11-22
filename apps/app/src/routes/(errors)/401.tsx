import { createFileRoute } from "@tanstack/react-router";
import { UnauthorizedScreen } from "../../components/errors/error-screens.tsx";

export const Route = createFileRoute("/(errors)/401")({
  component: () => <UnauthorizedScreen />,
});
