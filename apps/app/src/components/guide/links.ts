/**
 * The guides the app links to (T-092): pages of the project's own
 * documentation, which every instance is built from, in the repository the
 * brand config names (@ce/brand, CR-120). Addresses of this deployment
 * never live here.
 */
import { docsUrl } from "@ce/brand";

export const GUIDES = {
  about: docsUrl("README.md#what-it-does"),
  agent: docsUrl("docs/self-hosting/connect-an-agent.md"),
  agentTools: docsUrl("docs/self-hosting/connect-an-agent.md#what-an-agent-can-do"),
  gettingStarted: docsUrl("docs/guide/getting-started.md"),
  workingWithAgent: docsUrl("docs/guide/working-with-your-agent.md"),
  domains: docsUrl("docs/self-hosting/domains.md#sending-domains"),
  google: docsUrl("docs/self-hosting/google.md"),
  microsoft: docsUrl("docs/self-hosting/microsoft.md"),
} as const;
