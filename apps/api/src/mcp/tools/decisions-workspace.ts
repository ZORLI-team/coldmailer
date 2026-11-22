/**
 * Agent decisions (CR-122) for the inbox, reply drafts, mailboxes, sending
 * domains, models, notifications, events and workspace settings.
 */
import { link, never, read, tool, write, WHY, type AgentDecision } from "./decision-kinds.ts";

const INBOX = "/inbox";
const MAILBOXES = "/mailboxes";
const DOMAINS = "/mailboxes/domains";
const MODELS = "/settings/models";
const SETTINGS = "/settings";

export const WORKSPACE_DECISIONS: Readonly<Record<string, AgentDecision>> = Object.freeze({
  // The inbox (T-034).
  listThreads: tool("read", "list_threads"),
  countThreads: tool("read", "get_inbox_counts"),
  getThread: tool("read", "get_thread"),
  searchThreads: tool("read", "search_threads"),
  pickThreadIntent: write("/inbox?thread={id}", { name: "set_thread_intent" }),
  listSavedViews: read(),
  saveSavedView: write(INBOX),
  removeSavedView: write(INBOX),
  issueLiveTicket: never(WHY.browser),
  openLive: never(WHY.browser),
  // Reply drafts (T-036, T-088): approving, undoing and discarding stay in the inbox.
  getThreadDraft: tool("read", "get_thread_draft"),
  listWaitingSharedDrafts: tool("read", "list_waiting_drafts"),
  getDraft: read({ name: "get_draft" }),
  listDraftVersions: read({ name: "list_draft_versions" }),
  approveDraft: tool("link", "get_handoff_link"),
  undoDraftApproval: link(INBOX, WHY.sends),
  editDraft: tool("write", "queue_reply_for_approval"),
  rewriteDraft: tool("write", "rewrite_draft"),
  discardDraft: link(INBOX, "discarding a reply draft is a person's call"),
  startThreadDraft: tool("write", "create_reply_draft"),
  // Mailboxes (T-023, T-025, T-026, T-040).
  listMailboxes: tool("read", "list_mailboxes"),
  getMailboxConnectOptions: tool("read", "get_mailbox_connect_options"),
  startMailboxOAuth: tool("write", "start_mailbox_connection"),
  connectSmtpMailbox: tool("link", "get_smtp_connect_link"),
  completeMailboxOAuth: never(WHY.browser),
  removeMailbox: link(MAILBOXES, "removing a mailbox stops its mail for good"),
  getMailboxHealth: tool("read", "get_mailbox_health"),
  resumeMailboxSends: link(MAILBOXES, WHY.sends),
  // Sending domains (T-028).
  listSendingDomains: tool("read", "list_domains"),
  addSendingDomain: tool("write", "add_domain"),
  updateSendingDomain: tool("write", "check_domain"),
  checkSendingDomain: tool("write", "check_domain"),
  removeSendingDomain: write(DOMAINS, { name: "remove_domain", destructive: true }),
  writeSendingDomainRecords: write(DOMAINS, { name: "write_domain_records", openWorld: true }),
  saveCloudflareToken: link(DOMAINS, WHY.secret),
  forgetCloudflareToken: link(DOMAINS, WHY.secret),
  // AI models (T-032): which model and its spend are an admin's; keys are typed in the app.
  getModels: read(),
  saveModelProfile: link(MODELS, WHY.admin),
  removeModelProfile: link(MODELS, WHY.admin),
  saveModelProviderKey: link(MODELS, WHY.secret),
  forgetModelProviderKey: link(MODELS, WHY.secret),
  // Notifications (T-038): a Slack incoming webhook's address is a secret.
  getSlackNotifications: read(),
  saveSlackWebhook: link("/settings/notifications", WHY.secret),
  removeSlackWebhook: link("/settings/notifications", WHY.secret),
  // Events and dead letters (T-007).
  listEvents: read(),
  getEvent: read(),
  listDeadLetters: read(),
  replayDeadLetter: never("replaying a handler may send email; operations are a person's"),
  // Workspace settings (T-016): sending rules include pause all and test mode.
  getSetting: read({ name: "get_workspace_setting" }),
  updateSetting: link(SETTINGS, "sending rules (pause all, send window, test mode) are a person's"),
  // Sharing (T-016): who sees a person's mailbox and items.
  listResources: read({ name: "list_items_of_kind" }),
  changeResourceScope: link(MAILBOXES, WHY.visibility),
});
