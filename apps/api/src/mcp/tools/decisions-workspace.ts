/**
 * Agent decisions (CR-122) for the inbox, reply drafts, mailboxes, sending
 * domains, models, notifications, events and workspace settings. Every
 * update that neither sends email nor takes a secret is an agent's
 * (CR-125): discarding a draft or undoing its approval, choosing models,
 * un-sharing, and workspace settings, except the changes `person-changes.ts`
 * keeps for a person (CR-139): turning Pause all sending off, the spend cap,
 * the main domain, a blank footer, reading private mailboxes, and sharing a mailbox.
 */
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

const INBOX = "/inbox";
const MAILBOXES = "/mailboxes";
const DOMAINS = "/mailboxes/domains";
const MODELS = "/settings/models";
const SETTINGS = "/settings";
const WITHDRAW = {
  name: "withdraw_reply_draft",
  title: "Discard a reply draft, or undo its approval before it goes; nothing is sent",
};
const MODEL = { name: "choose_model", title: "Choose or clear the model for a slot" };
// CR-127: saving and removing a view share one tool, so attributes fit within MCP_TOOLS_MAX.
const SAVED_VIEW = { name: "manage_saved_view", title: "Save or remove one of your inbox views" };

const SIGNATURE = {
  name: "manage_signature",
  title: "Read or save your email signatures, and what each mailbox's sender tags say",
};
const TEST_NOTE =
  "Sends one email to you, at the address you sign in with; sends no email to anyone else.";

export { resumesSending, SENDING_PAUSE_SECTION } from "./person-changes.ts";

export const WORKSPACE_DECISIONS: Readonly<Record<string, AgentDecision>> = Object.freeze({
  // The inbox (T-034).
  listThreads: tool("read", "list_threads"),
  countThreads: tool("read", "get_inbox_counts"),
  getThread: tool("read", "get_thread"),
  searchThreads: tool("read", "search_threads"),
  pickThreadIntent: write("/inbox?thread={id}", { name: "set_thread_intent" }),
  // CR-139: the assignee may approve the thread's drafts.
  assignThread: never(WHY.approves),
  listSavedViews: read(),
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
    name: "email_yourself_a_test",
    note: TEST_NOTE,
    openWorld: true,
  }),
  syncMailbox: write(MAILBOXES, { name: "sync_mailbox" }),
  // Sending domains (T-028).
  listSendingDomains: tool("read", "list_domains"),
  addSendingDomain: tool("write", "add_domain"),
  updateSendingDomain: tool("write", "check_domain"),
  checkSendingDomain: tool("write", "check_domain"),
  removeSendingDomain: write(DOMAINS, { name: "remove_domain", destructive: true }),
  writeSendingDomainRecords: write(DOMAINS, { name: "write_domain_records", openWorld: true }),
  saveCloudflareToken: link(DOMAINS, WHY.secret),
  forgetCloudflareToken: link(DOMAINS, WHY.secret),
  // AI models (T-032): choosing models is an agent's too (CR-125); keys are typed in the app.
  getModels: read(),
  saveModelProfile: write(MODELS, { group: action(MODEL, "save") }),
  removeModelProfile: write(MODELS, { group: action(MODEL, "remove") }),
  saveModelProviderKey: link(MODELS, WHY.secret),
  forgetModelProviderKey: link(MODELS, WHY.secret),
  // Events and dead letters (T-007).
  listEvents: read(),
  getEvent: read(),
  listDeadLetters: read(),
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
