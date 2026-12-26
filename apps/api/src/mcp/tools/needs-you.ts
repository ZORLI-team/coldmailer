/**
 * `show_needs_you` (CR-159, the first card of CR-142): what waits for a
 * person right now, most urgent first, each with the screen where they act
 * on it. Claude and ChatGPT show it as a card (`../cards/needs-you.ts`);
 * the answer carries the same facts and words for a host without cards. It
 * reads what Home reads, through the same routes as the person, and changes
 * nothing: approving and sending stay a person's click in the app
 * (AC-F049-3). A part that cannot be read is named in `unavailable`, so the
 * card never says all is clear when it could not look.
 */
import { MCP_CARD_NAMES_MAX } from "@ce/core/constants";
import { z } from "zod";
import { AgentToolError } from "../../platform/buildbase/index.ts";
import { NEEDS_YOU_URI, NEEDS_YOU_TOOL } from "../cards/index.ts";
import type { WorkspaceApi } from "../workspace-api.ts";
import { defineOutreachTool, workspaceField } from "./define.ts";
import { APP_PATHS } from "./links.ts";
import { pageOf, part, TASKS_SUMMARY, type Page, type Row } from "./status.ts";

interface Item {
  readonly kind: string;
  readonly count: number;
  /** More pages wait, so the count is "at least". */
  readonly more: boolean;
  readonly title: string;
  readonly detail: string | null;
  readonly action: string;
  readonly app_url: string;
}

interface Waiting {
  kind: string;
  count: number;
  more?: boolean;
  /** The words after the number, for one and for several. */
  one: string;
  many: string;
  detail: string | null;
  action: string;
  path: string;
}

/** The first names, then how many more: "Copperleaf, Brightside and 3 more". */
function named(rows: readonly Row[], key: string, count: number, more = false): string | null {
  const names = rows
    .map((row) => row[key])
    .filter((name): name is string => typeof name === "string" && name.trim() !== "")
    .slice(0, MCP_CARD_NAMES_MAX);
  if (names.length === 0) return null;
  const rest = count - names.length;
  return rest > 0 ? `${names.join(", ")} and ${rest}${more ? "+" : ""} more` : names.join(", ");
}

/** The one row's id, when exactly one waits, so its link opens it. */
function only(rows: readonly Row[], count: number, more: boolean, key: string): string | null {
  const id = rows[0]?.[key];
  return count === 1 && !more && typeof id === "string" ? id : null;
}

const NOBODY: Page = { items: [], more: false };

/** Shared drafts to approve; none for a person whose role does not approve them. */
async function draftsToApprove(api: WorkspaceApi): Promise<Page> {
  try {
    return await pageOf(api, "/v1/drafts/waiting");
  } catch (error) {
    if (error instanceof AgentToolError && error.code === "forbidden") return NOBODY;
    throw error;
  }
}

function mailboxesOf({ items }: Page): Waiting {
  const out = items.filter((row) => row["status"] === "reconnect_needed");
  return {
    kind: "mailboxes_signed_out",
    count: out.length,
    one: "mailbox is signed out",
    many: "mailboxes are signed out",
    detail: named(out, "address", out.length),
    action: "Reconnect",
    path: APP_PATHS.mailboxes,
  };
}

function domainsOf({ items }: Page): Waiting {
  const failing = items.filter((row) => row["status"] === "failing");
  return {
    kind: "domains_failing",
    count: failing.length,
    one: "sending domain fails its checks",
    many: "sending domains fail their checks",
    detail: named(failing, "domain", failing.length),
    action: "Fix",
    path: APP_PATHS.recordsToFix,
  };
}

function draftsOf({ items, more }: Page): Waiting {
  const threadId = only(items, items.length, more, "threadId");
  return {
    kind: "drafts_to_approve",
    count: items.length,
    more,
    one: "draft to approve",
    many: "drafts to approve",
    detail: "In shared mailboxes",
    action: "Open",
    path: threadId === null ? APP_PATHS.teamInbox : APP_PATHS.thread(threadId),
  };
}

function repliesOf(count: number, threads: Page): Waiting {
  const threadId = only(threads.items, count, false, "id");
  return {
    kind: "threads_needing_reply",
    count,
    one: "conversation needs a reply",
    many: "conversations need a reply",
    detail: named(threads.items, "subject", count),
    action: "Reply",
    path: threadId === null ? APP_PATHS.inbox : APP_PATHS.thread(threadId),
  };
}

function firstEmailsOf({ items, more }: Page): Waiting {
  const contactId = only(items, items.length, more, "contactId");
  return {
    kind: "first_emails_to_review",
    count: items.length,
    more,
    one: "first email to review",
    many: "first emails to review",
    detail: named(items, "companyName", items.length, more),
    action: "Review",
    path: contactId === null ? APP_PATHS.review : APP_PATHS.reviewContact(contactId),
  };
}

/** Results to approve, and work that is blocked or failed (CR-224). */
function tasksOf(summary: Row): Waiting {
  const count = summary["needsYou"];
  return {
    kind: "tasks_needing_you",
    count: typeof count === "number" ? count : 0,
    one: "task needs you",
    many: "tasks need you",
    detail: "Results to approve, or work that is stuck",
    action: "Open",
    path: APP_PATHS.tasks,
  };
}

function itemOf(waiting: Waiting, api: WorkspaceApi): Item {
  const { kind, count, more = false, one, many, detail, action, path } = waiting;
  return {
    kind,
    count,
    more,
    title: `${count}${more ? "+" : ""} ${count === 1 && !more ? one : many}`,
    detail,
    action,
    app_url: api.appUrl(path),
  };
}

/** How many threads need a reply, and the newest of them for their subjects. */
async function replies(api: WorkspaceApi): Promise<Waiting> {
  const [{ counts }, threads] = await Promise.all([
    api.get("/v1/threads/counts"),
    pageOf(api, "/v1/threads?filter=needs_reply"),
  ]);
  const count = (counts as Row | undefined)?.["needs_reply"];
  return repliesOf(typeof count === "number" ? count : threads.items.length, threads);
}

export const showNeedsYouTool = defineOutreachTool({
  name: NEEDS_YOU_TOOL,
  title: "Show what needs you",
  description:
    "Shows the person what waits for them right now, as a card where the app you run in has cards: mailboxes signed out, sending domains failing their checks, shared reply drafts to approve, conversations that need a reply, researched first emails to review and agents' tasks that need a decision or are stuck, each with how many, the first few by name and the app screen to act on it. Use it when they ask what needs them, what is waiting or what to do today. The card already lists it all, so do not repeat it; without a card, say the items with their app_url. For setup steps and campaign results use get_outreach_status. Changes nothing.",
  access: "read",
  card: NEEDS_YOU_URI,
  input: z.object({ workspaceId: workspaceField }),
  run: async (_input, api) => {
    const reads: Record<string, Promise<Waiting | null>> = {
      mailboxes: part(pageOf(api, "/v1/mailboxes").then(mailboxesOf)),
      "sending domains": part(pageOf(api, "/v1/domains").then(domainsOf)),
      drafts: part(draftsToApprove(api).then(draftsOf)),
      inbox: part(replies(api)),
      review: part(pageOf(api, "/v1/review").then(firstEmailsOf)),
      tasks: part(api.get(TASKS_SUMMARY).then(tasksOf)),
    };
    const names = Object.keys(reads);
    const parts = await Promise.all(Object.values(reads));
    const items = parts
      .filter((waiting): waiting is Waiting => waiting !== null && waiting.count > 0)
      .map((waiting) => itemOf(waiting, api));
    const unavailable = names.filter((_name, index) => parts[index] === null);
    return {
      items,
      allClear: items.length === 0 && unavailable.length === 0,
      unavailable,
      checkedAt: new Date().toISOString(),
      app_url: api.appUrl("/"),
    };
  },
});
