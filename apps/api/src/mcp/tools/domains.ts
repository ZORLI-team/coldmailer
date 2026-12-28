/**
 * Sending domains (T-089, CR-112): the workspace's domains with their MX,
 * SPF, DKIM and DMARC checks, adding one and checking it again. Each is a DNS
 * lookup; none sends email or changes DNS. Writing records through
 * Cloudflare needs the workspace's Cloudflare token, which stays in the app.
 */
import { idPattern } from "@ce/core/ids";
import { z } from "zod";
import { domainChangesSchema, newDomainSchema } from "../../features/domains/http/schemas.ts";
import { defineOutreachTool, workspaceField } from "./define.ts";
import { APP_PATHS, linked } from "./links.ts";

const DOMAIN_ID = idPattern("dom");
const dkimSelector = domainChangesSchema.shape.dkimSelector
  .optional()
  .describe("The DKIM selector to check, such as `google`; null checks the usual ones.");

export const listSendingDomainsTool = defineOutreachTool({
  name: "list_domains",
  title: "List sending domains",
  description:
    "Lists the workspace's sending domains with each DNS record's check (MX, SPF, DKIM, DMARC: found, expected, passing), whether its mailboxes may send, whether the NordSpam blocklist names it (Spamhaus is not asked), and domains of connected mailboxes not added yet.",
  access: "read",
  input: z.object({ workspaceId: workspaceField }),
  run: async (_input, api) => linked(await api.get("/v1/domains"), api.appUrl(APP_PATHS.domains)),
});

export const addSendingDomainTool = defineOutreachTool({
  name: "add_domain",
  title: "Add a sending domain",
  description:
    "Adds a sending domain and checks its DNS records now (lookups only). Answers the records to add at the DNS host when one fails. Sends no email and changes no DNS.",
  access: "write",
  input: z.object({
    workspaceId: workspaceField,
    domain: newDomainSchema.shape.domain.describe("The domain, such as trybrightside.co."),
    dkimSelector,
  }),
  run: async ({ domain, dkimSelector: selector }, api) =>
    linked(
      await api.send("POST", "/v1/domains", { domain, dkimSelector: selector ?? null }),
      api.appUrl(APP_PATHS.domains),
    ),
});

export const checkSendingDomainTool = defineOutreachTool({
  name: "check_domain",
  title: "Check a sending domain again",
  description:
    "Checks a sending domain's MX, SPF, DKIM and DMARC records again now (lookups only), after the person changed DNS. Give dkimSelector to change which DKIM selector is checked. Sends no email and changes no DNS.",
  access: "write",
  input: z.object({
    workspaceId: workspaceField,
    domainId: z.string().regex(DOMAIN_ID).describe("The domain's id, from list_domains."),
    dkimSelector,
  }),
  run: async ({ domainId, dkimSelector: selector }, api) => {
    const answer =
      selector === undefined
        ? await api.send("POST", `/v1/domains/${domainId}/check`, undefined)
        : await api.send("PATCH", `/v1/domains/${domainId}`, { dkimSelector: selector });
    return linked(answer, api.appUrl(APP_PATHS.domains));
  },
});
