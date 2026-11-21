import { createFileRoute } from "@tanstack/react-router";
import { ForbiddenScreen } from "../../components/errors/error-screens.tsx";

export const Route = createFileRoute("/(errors)/403")({
  component: () => <ForbiddenScreen />,
});
