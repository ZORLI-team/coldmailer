/**
 * `/settings/connect-agent` (T-095, CR-114; boards ConnectAgent and
 * MobileAgent): where Connect an agent opens, for every member: the MCP
 * address to add to an AI agent, whether agent sign-in is ready
 * (`GET /v1/mcp/connection`), each client's steps, and what an agent can do
 * and what stays a person's click. It was a card on Settings: developers
 * (T-088) until this task. Loaded only when opened, with its own words.
 */
import { createFileRoute } from "@tanstack/react-router";
import { ConnectAgentScreen } from "./components/connect-agent-screen.tsx";

export const Route = createFileRoute("/settings/connect-agent/")({
  component: ConnectAgentScreen,
});
