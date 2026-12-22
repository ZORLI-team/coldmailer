/**
 * The cards the MCP server serves as `ui://` resources (CR-159), for hosts
 * that render MCP Apps. A tool names its card with `card` in
 * `defineOutreachTool`; a host without cards shows the tool's text.
 */
import { defineAgentResource, type AgentResource } from "../../platform/buildbase/index.ts";
import {
  CARD_MIME_TYPE,
  NEEDS_YOU_TEXT,
  NEEDS_YOU_TOOL,
  NEEDS_YOU_URI,
  renderNeedsYouCard,
} from "./needs-you-page.ts";

export const AGENT_CARDS: readonly AgentResource[] = Object.freeze([
  defineAgentResource({
    uri: NEEDS_YOU_URI,
    name: "needs_you_card",
    title: NEEDS_YOU_TEXT.heading,
    description: `The card ${NEEDS_YOU_TOOL} is shown in.`,
    mimeType: CARD_MIME_TYPE,
    read: renderNeedsYouCard,
  }),
]);

export { CARD_MIME_TYPE, NEEDS_YOU_TOOL, NEEDS_YOU_URI } from "./needs-you-page.ts";
