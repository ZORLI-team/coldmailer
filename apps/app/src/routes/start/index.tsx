/** `/start` (CR-151): a first offer, persona and sequence from the website's address. */
import { createFileRoute } from "@tanstack/react-router";
import { StartScreen } from "./components/start-screen.tsx";

export const Route = createFileRoute("/start/")({
  component: StartScreen,
});
