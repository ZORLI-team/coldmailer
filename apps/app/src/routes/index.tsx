/**
 * `/` is Home (T-092, CR-114): getting started, the next step, the agent
 * card and the guides. Its screen and words load with its own chunk.
 */
import { createFileRoute } from "@tanstack/react-router";
import { HomeScreen } from "./home/components/home-screen.tsx";

export const Route = createFileRoute("/")({
  component: HomeScreen,
});
