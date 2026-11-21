/**
 * Connecting mailboxes (T-089, CR-112): what may be connected, the provider's
 * sign-in page for a Google or Microsoft mailbox, and each mailbox's health.
 * The owner's decision: an agent never receives a mailbox password. A Google
 * or Microsoft mailbox is connected by the person opening the sign-in page
 * the agent gets (the callback finishes in their browser, as in the app); an
 * SMTP and IMAP mailbox only by the person in the app's form, which
 * `get_smtp_connect_link` points to. No tool here takes a password.
 */
import { AgentToolError } from "../../platform/buildbase/index.ts";
import { z } from "zod";
import { defineOutreachTool, workspaceField } from "./define.ts";
import { APP_PATHS, linked } from "./links.ts";

const APP_ID = /^app_[0-9A-HJKMNP-TV-Z]{26}$/;

export const getMailboxConnectOptionsTool = defineOutreachTool({
  name: "get_mailbox_connect_options",
  title: "Mailbox connect options",
  description:
    "Lists the provider apps a Google or Microsoft mailbox may be connected through (pass one's id to start_mailbox_connection), whether this server can connect Google, Microsoft and SMTP/IMAP mailboxes, and the ports accepted.",
  access: "read",
  input: z.object({ workspaceId: workspaceField }),
  run: (_input, api) => api.get("/v1/mailboxes/connect-options"),
});

export const startMailboxConnectionTool = defineOutreachTool({
  name: "start_mailbox_connection",
  title: "Start connecting a Google or Microsoft mailbox",
  description:
    "Starts connecting a Google or Microsoft mailbox through a provider app and answers authorizationUrl, the provider's sign-in page: give it to the person to open in their browser; they sign in there and land back in the app with the mailbox connected. You never see a password or token. The page works once and expires after a few minutes. For any other mail host use get_smtp_connect_link. Sends no email.",
  access: "write",
  input: z.object({
    workspaceId: workspaceField,
    providerAppId: z
      .string()
      .regex(APP_ID)
      .describe("The provider app's id, from get_mailbox_connect_options."),
    visibility: z
      .enum(["personal", "shared"])
      .describe("personal: private, its content the person's alone; shared: every member sees it."),
  }),
  run: async ({ providerAppId, visibility }, api) => {
    if (api.appOrigin === null)
      throw new AgentToolError(
        "This server does not know the app's address, so the sign-in cannot return there. Ask the person to connect the mailbox in the app (Mailboxes, then Connect a mailbox).",
        { code: "unavailable", details: { code: "mcp.app_origin_unknown" } },
      );
    const answer = await api.send(
      "POST",
      "/v1/mailboxes/oauth/start",
      { providerAppId, visibility },
      { Origin: api.appOrigin },
    );
    return linked(
      { ...answer, needsPerson: "Open authorizationUrl in your browser and sign in." },
      api.appUrl(APP_PATHS.connectMailbox),
    );
  },
});

export const getSmtpConnectLinkTool = defineOutreachTool({
  name: "get_smtp_connect_link",
  title: "Link to connect an SMTP and IMAP mailbox",
  description:
    "Answers the app's link where the person connects any other mailbox with SMTP and IMAP, typing its password there. Link only: an agent never receives a mailbox password and no tool takes one. Changes nothing.",
  access: "link",
  input: z.object({ workspaceId: workspaceField }),
  run: (_input, api) =>
    Promise.resolve(
      linked(
        {
          needsPerson:
            "Open app_url, choose SMTP and IMAP, and enter the address, servers and password (often an app password).",
        },
        api.appUrl(APP_PATHS.connectMailbox),
      ),
    ),
});

export const getMailboxHealthTool = defineOutreachTool({
  name: "get_mailbox_health",
  title: "Mailbox health",
  description:
    "Every mailbox's health you may see: its status, what it sent today, and whether its sending is paused and why. A person resumes a paused mailbox in the app.",
  access: "read",
  input: z.object({ workspaceId: workspaceField }),
  run: async (_input, api) =>
    linked(await api.get("/v1/mailboxes/health"), api.appUrl(APP_PATHS.mailboxes)),
});
