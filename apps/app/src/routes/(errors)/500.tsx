import { createFileRoute } from "@tanstack/react-router";
import { GeneralErrorScreen } from "../../components/errors/error-screens.tsx";

export const Route = createFileRoute("/(errors)/500")({
  component: () => <GeneralErrorScreen />,
});
