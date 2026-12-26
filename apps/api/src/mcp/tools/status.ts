/**
 * `get_outreach_status` (CR-150): one read for "where do we stand and what
 * is next?". An agent asked to help set a workspace up had to call eight
 * tools before its first useful answer. This reads the same routes at once,
 * as the person: each setup step in Home's order with whether it is done and
 * the screen that does it, the next one, what waits for a person now, and
 * the last days' results per campaign. A route the person may not read is
 * named in `unavailable` instead of failing the rest. It changes nothing.
 */
import { z } from "zod";
import { AgentToolError } from "../../platform/buildbase/index.ts";
import type { WorkspaceApi } from "../workspace-api.ts";
import { defineOutreachTool, workspaceField } from "./define.ts";
import { APP_PATHS } from "./links.ts";

export type Row = Record<string, unknown>;
export interface Page {
  readonly items: readonly Row[];
  readonly more: boolean;
}

const READS = {
  mailboxes: "/v1/mailboxes",
  domains: "/v1/domains",
  offers: "/v1/offers",
  personas: "/v1/personas",
  sequences: "/v1/sequences",
  companies: "/v1/companies",
  campaigns: "/v1/campaigns",
  review: "/v1/review",
} as const;
type ListName = keyof typeof READS;
/** How many tasks wait for a person, and how the others stand. */
export const TASKS_SUMMARY = "/v1/tasks/summary";
const LIST_NAMES = Object.keys(READS) as ListName[];

/** Signed out, or refused for good: the whole call fails. A part the person may not read is null. */
const TOLERATED: ReadonlySet<string> = new Set(["forbidden", "not_found", "unavailable"]);

export async function part<T>(read: Promise<T>): Promise<T | null> {
  try {
    return await read;
  } catch (error) {
    if (error instanceof AgentToolError && TOLERATED.has(error.code)) return null;
    throw error;
  }
}

export async function pageOf(api: WorkspaceApi, path: string): Promise<Page> {
  const answer = await api.get(path);
  const items = Array.isArray(answer["items"]) ? (answer["items"] as Row[]) : [];
  return { items, more: (answer["nextCursor"] ?? null) !== null };
}

const SENDS: ReadonlySet<unknown> = new Set(["connected", "degraded"]);

interface Step {
  readonly id: string;
  readonly from: ListName;
  readonly done: (row: Row) => boolean;
  readonly path: string;
  readonly tools: readonly string[];
}

/** Home's steps, in its order, except calibration, which belongs to one persona. */
const STEPS: readonly Step[] = [
  {
    id: "connect_mailbox",
    from: "mailboxes",
    done: (row) => SENDS.has(row["status"]),
    path: APP_PATHS.connectMailbox,
    tools: ["start_mailbox_connection", "get_smtp_connect_link"],
  },
  {
    id: "sending_domain",
    from: "domains",
    done: (row) => row["status"] === "passing" && row["main"] !== true,
    path: APP_PATHS.domains,
    tools: ["add_domain", "list_domains", "check_domain"],
  },
  {
    id: "offer",
    from: "offers",
    done: () => true,
    path: APP_PATHS.offers,
    tools: ["create_offer"],
  },
  {
    id: "persona",
    from: "personas",
    done: () => true,
    path: APP_PATHS.personas,
    tools: ["list_persona_templates", "start_persona_from_template"],
  },
  {
    id: "sequence",
    from: "sequences",
    done: () => true,
    path: APP_PATHS.sequences,
    tools: ["list_sequence_templates", "start_sequence_from_template"],
  },
  {
    id: "companies",
    from: "companies",
    done: () => true,
    path: APP_PATHS.importCompanies,
    tools: ["find_companies", "preview_import", "import_companies"],
  },
  {
    id: "launch_campaign",
    from: "campaigns",
    done: (row) => (row["launchedAt"] ?? null) !== null,
    path: APP_PATHS.campaigns,
    tools: ["create_campaign", "get_handoff_link"],
  },
];

type Lists = Record<ListName, Page | null>;

function stepsOf(lists: Lists, api: WorkspaceApi) {
  return STEPS.map(({ id, from, done, path, tools }) => {
    const page = lists[from];
    const state =
      page === null
        ? "unknown"
        : page.items.some(done)
          ? "done"
          : page.items.length > 0
            ? page.more
              ? "unknown"
              : "started"
            : "todo";
    return { step: id, state, tools, app_url: api.appUrl(path) };
  });
}

function campaignsOf(page: Page | null, results: Row | null) {
  if (page === null) return null;
  const counted = Array.isArray(results?.["byCampaign"]) ? (results["byCampaign"] as Row[]) : [];
  const byId = new Map(counted.map((row) => [row["key"], row]));
  return page.items.map((campaign) => {
    const counts = byId.get(campaign["id"]);
    return {
      id: campaign["id"],
      name: campaign["name"],
      status: campaign["status"],
      sent: counts?.["sent"] ?? 0,
      replied: counts?.["replied"] ?? 0,
      positive: counts?.["positive"] ?? 0,
    };
  });
}

export const getOutreachStatusTool = defineOutreachTool({
  name: "get_outreach_status",
  title: "Where the workspace stands and what is next",
  description:
    "Start here. One read of the whole workspace: each setup step (mailbox, sending domain, offer, persona, sequence, companies, campaign) as done, started, todo or unknown, with the tools and the app screen for it; the next step; what waits for a person now (threads that need a reply, researched first emails to review, agents' tasks that need a decision or are stuck, mailboxes signed out, sending domains failing their checks); and each campaign's state with what it sent and its replies over the last days. Changes nothing.",
  access: "read",
  input: z.object({ workspaceId: workspaceField }),
  run: async (_input, api) => {
    const [pages, inbox, tasks, results] = await Promise.all([
      Promise.all(LIST_NAMES.map((name) => part(pageOf(api, READS[name])))),
      part(api.get("/v1/threads/counts")),
      part(api.get(TASKS_SUMMARY)),
      part(api.get("/v1/results")),
    ]);
    const lists = Object.fromEntries(
      LIST_NAMES.map((name, index) => [name, pages[index] ?? null]),
    ) as Lists;
    const steps = stepsOf(lists, api);
    const counts = (inbox?.["counts"] ?? null) as Row | null;
    const { mailboxes, domains, review } = lists;
    return {
      steps,
      nextStep: steps.find((step) => step.state === "todo" || step.state === "started") ?? null,
      waiting: {
        threadsNeedingReply: counts?.["needs_reply"] ?? null,
        firstEmailsToReview: review?.items.length ?? null,
        moreFirstEmails: review?.more ?? false,
        tasksNeedingYou: tasks?.["needsYou"] ?? null,
        mailboxesSignedOut:
          mailboxes?.items
            .filter((row) => row["status"] === "reconnect_needed")
            .map((row) => row["address"]) ?? null,
        domainsFailing:
          domains?.items.filter((row) => row["status"] === "failing").map((row) => row["domain"]) ??
          null,
      },
      campaigns: campaignsOf(lists.campaigns, results),
      resultsDays: results?.["days"] ?? null,
      unavailable: [
        ...LIST_NAMES.filter((name) => lists[name] === null),
        ...(inbox === null ? ["inbox"] : []),
        ...(tasks === null ? ["tasks"] : []),
        ...(results === null ? ["results"] : []),
      ],
      app_url: api.appUrl("/"),
    };
  },
});
