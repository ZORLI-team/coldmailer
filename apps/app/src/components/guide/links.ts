/**
 * The guides the app links to (T-092): pages of the project's own
 * documentation, which every instance is built from. Addresses of this
 * deployment never live here.
 */
const DOCS = "https://github.com/ZORLI-team/coldmailer/blob/main/";

export const GUIDES = {
  about: `${DOCS}README.md#what-it-does`,
  agent: `${DOCS}docs/self-hosting/connect-an-agent.md`,
  agentTools: `${DOCS}docs/self-hosting/connect-an-agent.md#what-an-agent-can-do`,
  domains: `${DOCS}docs/self-hosting/domains.md#sending-domains`,
  google: `${DOCS}docs/self-hosting/google.md`,
  microsoft: `${DOCS}docs/self-hosting/microsoft.md`,
} as const;
