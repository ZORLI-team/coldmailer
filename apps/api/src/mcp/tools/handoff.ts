/**
 * What only a person does (T-089, CR-112, the owner's decision of
 * 2026-11-21): anything that starts real email is a person's click in the
 * app. `get_handoff_link` answers the exact screen: a campaign's page to
 * launch or resume it (with its state and launch checks, so the agent can
 * say what is missing), the review queue to approve researched contacts and
 * their angles into a campaign, and a thread to approve its reply. It
 * changes nothing.
 */
import { idPattern } from "@ce/core/ids";
import { z } from "zod";
import { AgentToolError } from "../../platform/buildbase/index.ts";
import { CAMPAIGN_ID } from "./campaigns.ts";
import { defineOutreachTool, workspaceField } from "./define.ts";
import { APP_PATHS, linked } from "./links.ts";

const THREAD_ID = idPattern("thr");
const CONTACT_ID = idPattern("ct");

const ACTIONS = ["launch_campaign", "resume_campaign", "review_contacts", "approve_reply"] as const;

const NEEDS_PERSON: Readonly<Record<(typeof ACTIONS)[number], string>> = Object.freeze({
  launch_campaign: "Open app_url and press Launch once the checks pass; sending starts then.",
  resume_campaign: "Open app_url and press Resume; sending starts again then.",
  review_contacts:
    "Open app_url to approve or reject each researched contact's first email; approved contacts are enrolled in the campaign.",
  approve_reply: "Open app_url to read the reply draft and approve it; only then is it sent.",
});

export const getHandoffLinkTool = defineOutreachTool({
  name: "get_handoff_link",
  title: "Link for what a person does in the app",
  description:
    "Answers the app screen where a person does what an agent may not, because it starts real email: launch_campaign or resume_campaign (campaignId; also answers the campaign's state and launch checks), review_contacts (optional contactId: approve researched contacts and their angles into a campaign), approve_reply (threadId: approve a reply draft). Link only; changes nothing.",
  access: "link",
  input: z.object({
    workspaceId: workspaceField,
    action: z.enum(ACTIONS),
    campaignId: z.string().regex(CAMPAIGN_ID).optional(),
    contactId: z.string().regex(CONTACT_ID).optional(),
    threadId: z.string().regex(THREAD_ID).optional(),
  }),
  run: async ({ action, campaignId, contactId, threadId }, api) => {
    const needsPerson = NEEDS_PERSON[action];
    if (action === "launch_campaign" || action === "resume_campaign") {
      if (campaignId === undefined) throw missing("campaignId");
      const { status, ready, checks } = await api.get(`/v1/campaigns/${campaignId}`);
      return linked(
        { action, needsPerson, campaign: { id: campaignId, status, ready, checks } },
        api.appUrl(APP_PATHS.campaign(campaignId)),
      );
    }
    if (action === "approve_reply") {
      if (threadId === undefined) throw missing("threadId");
      const { draft } = await api.get("/v1/drafts", { threadId });
      return linked({ action, needsPerson, draft }, api.appUrl(APP_PATHS.thread(threadId)));
    }
    const path = contactId === undefined ? APP_PATHS.review : APP_PATHS.reviewContact(contactId);
    return linked({ action, needsPerson }, api.appUrl(path));
  },
});

function missing(field: string): AgentToolError {
  return new AgentToolError(`Give ${field} for this action.`, {
    code: "bad_request",
    details: { code: "mcp.field_required", field },
  });
}
