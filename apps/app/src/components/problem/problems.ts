/**
 * What each screen calls a failed request, and the error codes it explains
 * in its own words (CR-123, UI-9). Codes no screen names fall back to the
 * app-wide words in COMMON, then to a general line with the reference
 * (api-problem.tsx). The API's own English never reaches people. Words
 * only these places use live in ./messages.json, which loads with the
 * screens instead of messages/en.json (the app's initial JavaScript).
 */
import { fillMessage } from "../../messages/fill.ts";
import { t, type MessageKey } from "../../messages/index.ts";
import words from "./messages.json";
import { SETTINGS_PROBLEMS } from "./settings-problems.ts";

export type WordKey = MessageKey | keyof typeof words;

function ownWord(key: WordKey): key is keyof typeof words {
  return Object.hasOwn(words, key);
}

/** The words for `key`, from ./messages.json or messages/en.json. */
export function say(key: WordKey, values: Readonly<Record<string, string | number>> = {}): string {
  return ownWord(key) ? fillMessage(words[key], values) : t(key, values);
}

export interface ProblemWords {
  title: MessageKey;
  codes: Readonly<Record<string, WordKey>>;
}

/** Codes any screen can meet, in the same words everywhere. */
export const COMMON: Readonly<Record<string, WordKey>> = {
  "client.network_failed": "errors.problem.network",
  "auth.forbidden": "errors.problem.forbidden",
  "auth.recent_sign_in_required": "errors.problem.recentSignIn",
  "auth.signed_out": "errors.problem.signedOut",
  "validation.invalid_input": "errors.problem.invalid",
  "resource.not_found": "errors.problem.notFound",
  "resource.conflict": "errors.problem.conflict",
  "dependency.unavailable": "errors.problem.unavailable",
  "billing.insufficient_credits": "errors.problem.noCredits",
  "billing.limit_reached": "errors.problem.limit",
  "billing.feature_not_in_plan": "errors.problem.notInPlan",
};

const RECENT_SIGN_IN = "auth.recent_sign_in_required";

/** Approving into a campaign and enrolling by hand meet the same guard (CR-158). */
const MEETING_UPCOMING = "booking.problem.meetingUpcoming";

/** First-run setup and Settings: deployment meet the same instance codes. */
const SETUP_CODES: Readonly<Record<string, WordKey>> = {
  "setup.token_not_configured": "setup.problem.tokenNotConfigured",
  "setup.invalid_token": "setup.problem.invalidToken",
  "setup.token_retired": "setup.problem.tokenRetired",
  "setup.recovery_token_weak": "setup.problem.recoveryTokenWeak",
  "setup.recovery_scope": "setup.problem.recoveryScope",
  "setup.not_instance_admin": "setup.problem.notInstanceAdmin",
  "setup.app_origins_invalid": "setup.problem.originsInvalid",
  "setup.app_origins_exclude_caller": "setup.problem.originsExcludeCaller",
  "setup.return_url_refused": "setup.problem.returnUrlRefused",
  "setup.secret_missing": "setup.problem.secretMissing",
  "setup.credentials_refused": "setup.problem.credentialsRefused",
  "buildbase.client_secret_refused": "setup.problem.clientSecretRefused",
  "buildbase.api_token_refused": "setup.problem.apiTokenRefused",
  "vault.master_key_missing": "setup.problem.masterKeyMissing",
  "vault.master_key_invalid": "setup.problem.masterKeyInvalid",
  "vault.master_key_wrong": "setup.problem.masterKeyWrong",
  "deployment.origin_unknown": "setup.problem.originUnknown",
  "deployment.origin_not_allowed": "setup.problem.originNotAllowed",
  "deployment.webhook_secret_missing": "setup.problem.webhookSecretMissing",
  "deployment.webhook_signature_failed": "setup.problem.webhookSignatureFailed",
  "deployment.gateway_not_set": "setup.problem.gatewayNotSet",
};

export const PROBLEMS = {
  campaigns: {
    title: "campaigns.problemTitle",
    codes: {
      "auth.forbidden": "campaigns.forbidden",
      "campaign.launch_checks_failed": "campaigns.problem.checks",
      "campaign.sequence_in_use": "campaigns.problem.sequenceInUse",
    },
  },
  companies: {
    title: "companies.problemTitle",
    codes: {
      "auth.forbidden": "companies.forbidden",
      "company.not_found": "companies.notFound",
      "contacts.address_taken": "contacts.problem.addressTaken",
      "contacts.being_emailed": "contacts.problem.beingEmailed",
      "contacts.closed": "contacts.problem.closed",
      "contacts.invalid_address": "contacts.problem.invalidAddress",
      "contacts.not_found": "contacts.problem.notFound",
      "suppression.suppressed": "contacts.problem.suppressed",
      "import.csv_unreadable": "companies.import.unreadable",
      "import.too_many_rows": "companies.import.tooManyRows",
      "import.too_many_columns": "companies.import.tooManyColumns",
      "import.no_domain_column": "companies.import.noDomainColumn",
      "import.bad_mapping": "companies.import.badMapping",
      "resource.conflict": "companies.import.conflict",
    },
  },
  deployment: { title: "setup.problemTitle", codes: SETUP_CODES },
  developers: {
    title: "trackingDomains.problemTitle",
    codes: {
      "auth.forbidden": "developers.forbidden",
      [RECENT_SIGN_IN]: "trackingDomains.recentSignIn",
    },
  },
  events: {
    title: "trackingDomains.problemTitle",
    codes: {
      "auth.forbidden": "events.problem.forbidden",
      "dead_letter.already_replayed": "events.problem.alreadyReplayed",
      "resource.not_found": "events.problem.notFound",
    },
  },
  inbox: {
    title: "inbox.problem.title",
    codes: {
      "auth.forbidden": "inbox.problem.forbidden",
      "resource.not_found": "inbox.problem.notFound",
      "approval.not_allowed": "inbox.problem.notAllowed",
      "approval.not_waiting": "inbox.problem.notWaiting",
      "approval.version_changed": "inbox.problem.versionChanged",
      "drafting.version_changed": "inbox.problem.versionChanged",
      "approval.undo_closed": "inbox.problem.undoClosed",
      "approval.body_invalid": "inbox.problem.bodyInvalid",
      "inbox.nothing_to_label": "inbox.problem.nothingToLabel",
      "inbox.assign_not_allowed": "inbox.problem.assignNotAllowed",
      "inbox.not_shared": "inbox.problem.notShared",
    },
  },
  mailboxConnect: {
    title: "mailboxConnect.problemTitle",
    codes: {
      "mailbox.address_taken": "mailboxConnect.problem.address_taken",
      "mailbox.connected_by_another_member": "mailboxConnect.problem.connected_by_another_member",
      "mailbox.oauth_denied": "mailboxConnect.problem.oauth_denied",
      "mailbox.oauth_state_invalid": "mailboxConnect.problem.oauth_state_invalid",
      "mailbox.oauth_other_person": "mailboxConnect.problem.oauth_other_person",
      "mailbox.provider_app_unusable": "mailboxConnect.problem.provider_app_unusable",
      "mailbox.provider_failed": "mailboxConnect.problem.provider_failed",
      "mailbox.provider_unavailable": "mailboxConnect.problem.provider_unavailable",
      "mailbox.workspace_inactive": "mailboxConnect.problem.workspace_inactive",
      "mailbox.limit_reached": "mailboxConnect.problem.limit_reached",
      "mailbox.credentials_refused": "mailboxConnect.problem.credentials_refused",
      "mailbox.server_unreachable": "mailboxConnect.problem.server_unreachable",
      "mailbox.code_invalid": "mailboxConnect.problem.code_invalid",
      "auth.forbidden": "mailboxConnect.forbidden",
    },
  },
  mailboxes: {
    title: "mailboxes.problemTitle",
    codes: {
      "auth.forbidden": "mailboxes.forbidden",
      "sender_details.not_allowed": "mailboxes.forbidden",
      "signature.not_allowed": "mailboxes.forbidden",
      "template.merge_tag_empty": "mailboxes.problem.tagEmpty",
      "domain.checks_failing": "mailboxes.problem.domain",
      "mailbox.not_readable": "mailboxes.problem.notReadable",
      "suppression.suppressed": "mailboxes.problem.suppressed",
      "test_email.mailbox_paused": "mailboxes.problem.paused",
      "test_email.no_address": "mailboxes.problem.noAddress",
      "test_email.no_step": "mailboxes.problem.noStep",
      "test_email.wait": "mailboxes.problem.wait",
      "ownership.in_use": "mailboxes.problem.inUse",
      "ownership.not_owner": "mailboxes.problem.notOwner",
    },
  },
  models: {
    title: "models.problemTitle",
    codes: { "auth.forbidden": "models.forbidden", [RECENT_SIGN_IN]: "models.recentSignIn" },
  },
  offers: {
    title: "offers.problemTitle",
    codes: {
      "auth.forbidden": "offers.forbidden",
      "offer.version_changed": "offers.versionChanged",
      "offer.address_refused": "offers.addressRefused",
      "offer.page_unreachable": "offers.pageUnreachable",
      "offer.draft_failed": "offers.draftFailed",
      "offer.answers_full": "offers.answersFull",
    },
  },
  personaAgent: {
    title: "personas.problemTitle",
    codes: {
      "auth.forbidden": "personas.forbidden",
      "persona.not_found": "personas.notFound",
      "persona.version_changed": "personas.versionChanged",
      "persona.offer_not_found": "personas.offerNotFound",
      "site_signal.unknown": "personas.signalGone",
      "ownership.in_use": "personas.share.inUse",
      "persona_agent.busy": "personas.agent.busy",
      "persona_agent.reply_failed": "personas.agent.replyFailed",
      "validation.invalid_input": "personas.agent.invalidDraft",
      "dependency.unavailable": "personas.agent.unavailable",
      "model.unavailable": "personas.agent.unavailable",
    },
  },
  personas: {
    title: "personas.problemTitle",
    codes: {
      "auth.forbidden": "personas.forbidden",
      "persona.not_found": "personas.notFound",
      "persona.version_changed": "personas.versionChanged",
      "persona.offer_not_found": "personas.offerNotFound",
      "site_signal.unknown": "personas.signalGone",
      "persona.draft_failed": "personas.draftFailed",
      "ownership.in_use": "personas.share.inUse",
    },
  },
  providerApps: {
    title: "providerApps.problemTitle",
    codes: {
      "auth.forbidden": "providerApps.forbidden",
      "provider_app.name_taken": "providerApps.problem.nameTaken",
      "provider_app.limit_reached": "providerApps.problem.limitReached",
      "provider_app.invalid_fields": "providerApps.problem.invalidFields",
    },
  },
  replyVoice: {
    title: "replyVoice.problemTitle",
    codes: { "auth.forbidden": "replyVoice.forbidden" },
  },
  ...SETTINGS_PROBLEMS,
  results: { title: "results.problemTitle", codes: { "auth.forbidden": "results.forbidden" } },
  review: {
    title: "review.problemTitle",
    codes: {
      "auth.forbidden": "review.forbidden",
      "review.not_enrollable": "review.problem.notEnrollable",
      "review.angle_offer_differs": "review.problem.offerDiffers",
      "review.time_zone_needed": "review.problem.timeZone",
      "review.sequence_slots_missing": "review.problem.slots",
      "review.angle_flagged": "review.problem.flagged",
      "review.already_reviewed": "review.problem.decided",
      "review.email_changed": "review.problem.emailChanged",
      "review.already_emailing": "review.problem.alreadyEmailing",
      "sequence.already_enrolled": "review.problem.enrolled",
      "calibration.no_companies": "review.problem.noCompanies",
      "proposal.no_longer_applies": "review.problem.stale",
      "campaign.contact_cooling_down": "review.problem.coolingDown",
      "campaign.archived": "review.problem.archived",
      "campaign.do_not_contact": "review.problem.doNotContact",
      "campaign.company_claimed": "review.problem.claimed",
      "booking.meeting_upcoming": MEETING_UPCOMING,
      "campaign.none_for_persona": "review.problem.noCampaign",
      "research_batch.running": "review.problem.researchRunning",
      "research_batch.nothing_to_research": "review.problem.nothingToResearch",
      "new_people.nothing_to_write": "review.problem.noNewPeople",
      "research_batch.not_running": "review.problem.researchNotRunning",
      "research.already_running": "review.problem.companyResearching",
    },
  },
  sendingDomains: {
    title: "sendingDomains.problemTitle",
    codes: { "auth.forbidden": "sendingDomains.forbidden" },
  },
  sequences: {
    title: "sequences.problemTitle",
    codes: {
      "auth.forbidden": "sequences.forbidden",
      "sequence.version_changed": "sequences.versionChanged",
      "booking.meeting_upcoming": MEETING_UPCOMING,
      "sequence.footer_required": "sequences.footer.missingTitle",
      "sequence.time_zone_needed": "review.problem.timeZone",
    },
  },
  setup: { title: "setup.problemTitle", codes: SETUP_CODES },
  templates: {
    title: "templates.problemTitle",
    codes: {
      "auth.forbidden": "templates.forbidden",
      "template_library.not_found": "templates.notFound",
      "dependency.unavailable": "templates.unreachable",
      "buildbase.api_token_refused": "templates.unreachable",
    },
  },
  trackingDomains: {
    title: "trackingDomains.problemTitle",
    codes: {
      "auth.forbidden": "trackingDomains.forbidden",
      [RECENT_SIGN_IN]: "trackingDomains.recentSignIn",
      "tracking_domain.invalid": "trackingDomains.problem.invalid",
      "tracking_domain.invalid_website": "trackingDomains.problem.invalidWebsite",
      "tracking_domain.already_added": "trackingDomains.problem.alreadyAdded",
      "tracking_domain.limit_reached": "trackingDomains.problem.limitReached",
      "tracking_domain.not_configured": "trackingDomains.problem.notConfigured",
      "tracking_domain.no_cname_target": "trackingDomains.problem.noCnameTarget",
      "tracking_domain.cloudflare_refused": "trackingDomains.problem.cloudflareRefused",
      "tracking_domain.cloudflare_unavailable": "trackingDomains.problem.cloudflareUnavailable",
    },
  },
} as const satisfies Readonly<Record<string, ProblemWords>>;

export type ProblemArea = keyof typeof PROBLEMS;
