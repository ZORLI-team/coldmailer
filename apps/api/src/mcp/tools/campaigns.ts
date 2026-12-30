/**
 * Campaigns and results (T-089, CR-112): read campaigns, create a draft,
 * change one, pause one (sending stops: every enrolment waits where it is)
 * and archive one (its enrolments stop for good and its companies are
 * released), and read the results. Launching or resuming starts real email,
 * so it stays a person's click in the app (`get_handoff_link`); no tool here
 * launches, resumes or enrols.
 */
import { RESULTS_PERIOD_DAYS_MAX } from "@ce/core/constants";
import { idPattern } from "@ce/core/ids";
import { campaigns } from "@ce/db";
import { z } from "zod";
import {
  CAMPAIGN_FIELDS,
  campaignChangesSchema,
  campaignInputSchema,
} from "../../features/campaigns/http/schemas.ts";
import { defineOutreachTool, workspaceField } from "./define.ts";
import { APP_PATHS, linked } from "./links.ts";
import { idOf } from "./offers.ts";
import { pageFields, pageQuery } from "./page.ts";

export const CAMPAIGN_ID = idPattern("cmp");
const campaignId = z
  .string()
  .regex(CAMPAIGN_ID)
  .describe("The campaign's id, from list_campaigns.");

const LAUNCH_BY_PERSON =
  "A person launches (or resumes) it in the app, at app_url, once its checks pass.";

export const listCampaignsTool = defineOutreachTool({
  name: "list_campaigns",
  title: "List campaigns",
  description: "Lists the workspace's campaigns with their state, newest first, a page at a time.",
  access: "read",
  input: z.object({
    workspaceId: workspaceField,
    status: z
      .enum(campaigns.status.enumValues)
      .optional()
      .describe("Only campaigns in this state."),
    ...pageFields(CAMPAIGN_FIELDS),
  }),
  run: ({ status, ...page }, api) => api.get("/v1/campaigns", { status, ...pageQuery(page) }),
});

export const getCampaignTool = defineOutreachTool({
  name: "get_campaign",
  title: "Read a campaign",
  description:
    "Reads a campaign: its offer, persona version, sequence, mailbox pool, A/B subjects, footer, state, and the launch checks a person needs passing before launching it in the app.",
  access: "read",
  input: z.object({ workspaceId: workspaceField, campaignId }),
  run: async ({ campaignId: id }, api) =>
    linked(await api.get(`/v1/campaigns/${id}`), api.appUrl(APP_PATHS.campaign(id))),
});

export const createCampaignTool = defineOutreachTool({
  name: "create_campaign",
  title: "Create a draft campaign",
  description: `Creates a draft campaign: its offer, persona version, sequence (one no other campaign runs), mailbox pool, A/B subjects, footer and, for something with a date, its last day (endsOn). A draft sends no email. ${LAUNCH_BY_PERSON}`,
  access: "write",
  input: z.object({ workspaceId: workspaceField, campaign: campaignInputSchema }),
  run: async ({ campaign }, api) => {
    const answer = await api.send("POST", "/v1/campaigns", campaign);
    return linked(
      { ...answer, needsPerson: LAUNCH_BY_PERSON },
      api.appUrl(APP_PATHS.campaign(idOf(answer))),
    );
  },
});

export const updateCampaignTool = defineOutreachTool({
  name: "update_campaign",
  title: "Change a campaign",
  description:
    "Changes a campaign's name, offer, persona version, sequence, mailbox pool, A/B subjects, footer or last day (only the fields given). Never launches or resumes it; sends no email.",
  access: "write",
  input: z.object({ workspaceId: workspaceField, campaignId, changes: campaignChangesSchema }),
  run: async ({ campaignId: id, changes }, api) =>
    linked(
      await api.send("PUT", `/v1/campaigns/${id}`, changes),
      api.appUrl(APP_PATHS.campaign(id)),
    ),
});

export const pauseCampaignTool = defineOutreachTool({
  name: "pause_campaign",
  title: "Pause a campaign",
  description:
    "Pauses a running campaign: sending stops and every enrolment waits where it is. Resuming starts email again, so a person does that in the app (get_handoff_link).",
  access: "write",
  input: z.object({ workspaceId: workspaceField, campaignId }),
  run: async ({ campaignId: id }, api) =>
    linked(
      await api.send("POST", `/v1/campaigns/${id}/pause`, undefined),
      api.appUrl(APP_PATHS.campaign(id)),
    ),
});

export const archiveCampaignTool = defineOutreachTool({
  name: "archive_campaign",
  title: "Archive a campaign",
  description:
    "Archives a draft, running or paused campaign for good: its enrolments stop (no further email), its companies are released for other campaigns, and its results stay. It cannot be undone. Sends no email.",
  access: "write",
  destructive: true,
  input: z.object({ workspaceId: workspaceField, campaignId }),
  run: async ({ campaignId: id }, api) =>
    linked(
      await api.send("POST", `/v1/campaigns/${id}/archive`, undefined),
      api.appUrl(APP_PATHS.campaign(id)),
    ),
});

export const getResultsTool = defineOutreachTool({
  name: "get_results",
  title: "Read results",
  description:
    "Reads sent, replied, positive, unsubscribed, bounced and booked meeting counts, in all and by persona, angle, subject line (bySubject), step, mailbox and who wrote them (byModel: an agent, or a person), for one campaign or all, over the last days.",
  access: "read",
  input: z.object({
    workspaceId: workspaceField,
    campaignId: campaignId.optional().describe("One campaign; every campaign when left out."),
    days: z
      .number()
      .int()
      .min(1)
      .max(RESULTS_PERIOD_DAYS_MAX)
      .optional()
      .describe("UTC days counted back from today, today included."),
  }),
  run: async ({ campaignId: id, days }, api) =>
    linked(
      await api.get("/v1/results", { campaignId: id, days }),
      api.appUrl(APP_PATHS.results, { campaign: id, days }),
    ),
});
