/**
 * Agent decisions (CR-122) for the inbox, reply drafts, mailboxes, sending
 * domains, notifications, events and workspace settings. Every update that
 * neither sends email nor takes a secret is an agent's (CR-125): discarding
 * a draft or undoing its approval, un-sharing, and workspace settings, except
 * the changes `person-changes.ts` keeps for a person (CR-139): turning Pause
 * all sending off, the main domain, a blank footer, reading private
 * mailboxes, and sharing a mailbox.
 */
import { APP_ROUTES } from "@ce/core/app-routes";
import {
  action,
  link,
  never,
  read,
  tool,
  write,
  WHY,
  type AgentDecision,
} from "./decision-kinds.ts";
import { settingNeedsPerson, sharesItem } from "./person-changes.ts";

const INBOX = APP_ROUTES.inbox;
const MAILBOXES = APP_ROUTES.mailboxes;
const DOMAINS = APP_ROUTES.domains;
const SETTINGS = APP_ROUTES.settings;
const WITHDRAW = {
  name: "withdraw_reply_draft",
  title: "Discard a reply draft, or undo its approval before it goes; nothing is sent",
};
// CR-127: saving and removing a view share one tool, so attributes fit within MCP_TOOLS_MAX.
const SAVED_VIEW = { name: "manage_saved_view", title: "List, save or remove your inbox views" };

const SIGNATURE = {
  name: "manage_signature",
  title: "Read or save your email signatures, and what each mailbox's sender tags say",
};
// CR-231: events that left the database, by file, then the events of one.
const OLDER_EVENTS = {
  name: "get_older_events",
  title: "List the files of older events, or read the events in one",
};
// CR-252: the test email of CR-163 and placement tests share one tool, within MCP_TOOLS_MAX.
const TEST_MAILBOX = {
  name: "test_mailbox",
  title:
    "Email yourself a test from a mailbox, or test whether its email reaches the inbox or spam (results take 2 to 30 minutes). Each sends one email, only to you or to mailboxes connected here",
};

export { resumesSending, SENDING_PAUSE_SECTION } from "./person-changes.ts";

export const WORKSPACE_DECISIONS: Readonly<Record<string, AgentDecision>> = Object.freeze({
  // The inbox (T-034).
  listThreads: tool("read", "list_threads"),
  countThreads: tool("read", "get_inbox_counts"),
  getThread: tool("read", "get_thread"),
  searchThreads: tool("read", "search_threads"),
  // An unsubscribe puts the person on do-not-contact, for good.
  pickThreadIntent: write(`${APP_ROUTES.inbox}?thread={id}`, {
    name: "set_thread_intent",
    destructive: true,
  }),
  // CR-139: the assignee may approve the thread's drafts.
  assignThread: never(WHY.approves),
  listSavedViews: read({ group: action(SAVED_VIEW, "list") }),
  saveSavedView: write(INBOX, { group: action(SAVED_VIEW, "save") }),
  removeSavedView: write(INBOX, { group: action(SAVED_VIEW, "remove") }),
  issueLiveTicket: never(WHY.browser),
  openLive: never(WHY.browser),
  // Reply drafts (T-036, T-088): approving stays in the inbox; discarding and undoing send nothing.
  getThreadDraft: tool("read", "get_thread_draft"),
  listWaitingSharedDrafts: tool("read", "list_waiting_drafts"),
  getDraft: read({ name: "get_draft" }),
  listDraftVersions: read({ name: "list_draft_versions" }),
  approveDraft: tool("link", "get_handoff_link"),
  undoDraftApproval: write(INBOX, { group: action(WITHDRAW, "undo_approval") }),
  editDraft: tool("write", "queue_reply_for_approval"),
  rewriteDraft: tool("write", "rewrite_draft"),
  discardDraft: write(INBOX, { group: action(WITHDRAW, "discard"), destructive: true }),
  startThreadDraft: tool("write", "create_reply_draft"),
  // Mailboxes (T-023, T-025, T-026, T-040).
  listMailboxes: tool("read", "list_mailboxes"),
  getMailboxConnectOptions: tool("read", "get_mailbox_connect_options"),
  startMailboxOAuth: tool("write", "start_mailbox_connection"),
  connectSmtpMailbox: tool("link", "get_smtp_connect_link"),
  completeMailboxOAuth: never(WHY.browser),
  removeMailbox: link(MAILBOXES, WHY.fresh),
  getMailboxHealth: tool("read", "get_mailbox_health"),
  // CR-168: stopping sends is an agent's too; starting them again stays a person's.
  pauseMailboxSends: write(MAILBOXES, { name: "pause_mailbox" }),
  resumeMailboxSends: link(MAILBOXES, WHY.sends),
  // CR-183: one mailbox's own bounce limits; agents read them in its health.
  saveBounceLimits: link(MAILBOXES, WHY.limits),
  // CR-163: signatures, a test email to the person themselves, and reading a mailbox now.
  listSignatures: read({ group: action(SIGNATURE, "list") }),
  saveSignature: write(MAILBOXES, { group: action(SIGNATURE, "save") }),
  // CR-164: the values of `{{sender_...}}`, which signatures use.
  listSenderDetails: read({ group: action(SIGNATURE, "list_sender_details") }),
  saveSenderDetails: write(MAILBOXES, { group: action(SIGNATURE, "save_sender_details") }),
  sendTestEmail: write(MAILBOXES, {
    group: action(TEST_MAILBOX, "email_yourself"),
    openWorld: true,
  }),
  // CR-252: where a mailbox's email lands, tested on the person's own mailboxes.
  startPlacementTest: write(MAILBOXES, {
    group: action(TEST_MAILBOX, "start_placement"),
    openWorld: true,
  }),
  listPlacementTests: read({ group: action(TEST_MAILBOX, "list_placement") }),
  syncMailbox: write(MAILBOXES, { name: "sync_mailbox" }),
  // Sending domains (T-028).
  listSendingDomains: tool("read", "list_domains"),
  addSendingDomain: tool("write", "add_domain"),
  updateSendingDomain: tool("write", "check_domain"),
  checkSendingDomain: tool("write", "check_domain"),
  removeSendingDomain: write(DOMAINS, { name: "remove_domain", destructive: true }),
  writeSendingDomainRecords: write(DOMAINS, { name: "write_domain_records", openWorld: true }),
  saveCloudflareToken: link(DOMAINS, WHY.secret),
  forgetCloudflareToken: link(DOMAINS, WHY.removesSecret),
  // Events and dead letters (T-007).
  listEvents: read(),
  getEvent: read(),
  listEventArchives: read({ group: action(OLDER_EVENTS, "files") }),
  getEventArchive: read({ group: action(OLDER_EVENTS, "read") }),
  listDeadLetters: read(),
  dismissDeadLetter: never("what failed is a person's to judge; operations are a person's"),
  replayDeadLetter: never("replaying a handler may send email; operations are a person's"),
  // Workspace settings (T-016): no workspace section holds a secret; instance ones answer 409.
  getSetting: read({ name: "get_workspace_setting" }),
  updateSetting: write(SETTINGS, {
    name: "update_workspace_setting",
    needsPerson: settingNeedsPerson,
  }),
  // Sharing (T-016): who sees a person's mailbox and items; the owner's own call, as in the app.
  listResources: read({ name: "list_items_of_kind" }),
  changeResourceScope: write(MAILBOXES, { name: "change_item_scope", needsPerson: sharesItem }),
});
