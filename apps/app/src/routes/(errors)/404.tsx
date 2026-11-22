import { createFileRoute } from "@tanstack/react-router";
import { NotFoundScreen } from "../../components/errors/error-screens.tsx";

export const Route = createFileRoute("/(errors)/404")({
  component: () => <NotFoundScreen />,
});
