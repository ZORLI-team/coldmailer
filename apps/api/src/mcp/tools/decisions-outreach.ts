/**
 * Agent decisions (CR-122) for setting up and running outreach: offers,
 * personas, templates, sequences, companies, fit, contacts,
 * review, calibration and research, campaigns, sends, results and tracking.
 * What starts email (launch, resume, enrol, approve) is a person's click;
 * rejecting and undoing a rejection, settling a stuck message and taking a
 * domain off do-not-contact are an agent's too (CR-125).
 */
import { APP_ROUTES } from "@ce/core/app-routes";
import { screenOf } from "./links.ts";
import { action, link, read, tool, write, WHY, type AgentDecision } from "./decision-kinds.ts";
import { TASKS } from "./decisions-tasks.ts";

const PERSONA = screenOf(APP_ROUTES.persona);
const REVIEW = APP_ROUTES.review;
const DNC = APP_ROUTES.doNotContact;
const REJECTION = {
  name: "reject_angle",
  title: "Reject a contact's angle, or undo your rejection",
};

// CR-181: applying and dismissing share one tool, so the research guide fits within MCP_TOOLS_MAX.
const PROPOSAL = {
  name: "answer_persona_proposal",
  title: "Apply or dismiss a change calibration proposes to a persona",
};
// CR-180: one tool for both, which makes room for manage_site_signals within MCP_TOOLS_MAX.
const ANSWERS = {
  name: "manage_offer_answers",
  title: "Add an approved answer to an offer, or remove one",
};

// CR-185: two tools each became one by action, which makes room for the task tools.
const CALIBRATION = {
  name: "calibrate_persona",
  title: "Start a persona's calibration, or mark one of its sample companies",
};
const TRACKING = {
  name: "set_tracking",
  title: "Set the link and open tracking of a campaign or a sequence step",
};

// CR-163: one tool for the four kinds, so the outreach tools fit within MCP_TOOLS_MAX.
const ARCHIVE = {
  name: "archive_or_restore_item",
  title: "Archive an offer, persona, sequence or company, or bring it back",
};
const archiving = (screen: string, name: string) => write(screen, { group: action(ARCHIVE, name) });

export const OUTREACH_DECISIONS: Readonly<Record<string, AgentDecision>> = Object.freeze({
  // Offers (T-043).
  listOffers: tool("read", "list_offers"),
  createOffer: tool("write", "create_offer"),
  getOffer: tool("read", "get_offer"),
  saveOfferVersion: tool("write", "update_offer"),
  addApprovedAnswer: write(screenOf(APP_ROUTES.offer), { group: action(ANSWERS, "add") }),
  removeApprovedAnswer: write(screenOf(APP_ROUTES.offer), {
    group: action(ANSWERS, "remove"),
    destructive: true,
  }),
  // Archiving (CR-123, FLOW-9): hidden from lists, kept whole, refused while in use.
  archiveOffer: archiving(screenOf(APP_ROUTES.offer), "archive_offer"),
  restoreOffer: archiving(screenOf(APP_ROUTES.offer), "restore_offer"),
  archivePersona: archiving(PERSONA, "archive_persona"),
  restorePersona: archiving(PERSONA, "restore_persona"),
  archiveSequence: archiving(screenOf(APP_ROUTES.sequence), "archive_sequence"),
  restoreSequence: archiving(screenOf(APP_ROUTES.sequence), "restore_sequence"),
  archiveCompany: archiving(screenOf(APP_ROUTES.company), "archive_company"),
  restoreCompany: archiving(screenOf(APP_ROUTES.company), "restore_company"),
  // Personas (T-044).
  listPersonas: tool("read", "list_personas"),
  createPersona: tool("write", "create_persona"),
  getPersona: tool("read", "get_persona"),
  savePersonaVersion: tool("write", "update_persona"),
  // The template library (T-046).
  listLibraryPersonas: tool("read", "list_persona_templates"),
  startLibraryPersona: tool("write", "start_persona_from_template"),
  listLibrarySequences: tool("read", "list_sequence_templates"),
  startLibrarySequence: tool("write", "start_sequence_from_template"),
  // Sequences (T-039): enrolling a contact starts email.
  listSequences: tool("read", "list_sequences"),
  createSequence: tool("write", "create_sequence"),
  getSequence: tool("read", "get_sequence"),
  saveSequenceVersion: tool("write", "update_sequence"),
  enrolContact: link(APP_ROUTES.sequences, WHY.sends),
  listEnrollments: read({ name: "list_sequence_contacts" }),
  stopEnrollment: write(APP_ROUTES.sequences, { name: "stop_sequence_contact", destructive: true }),
  // Companies and imports (T-047).
  listCompanies: tool("read", "list_companies"),
  getCompany: tool("read", "get_company"),
  previewImport: tool("read", "preview_import"),
  runImport: tool("write", "import_companies"),
  listImports: tool("read", "list_imports"),
  getImport: read(),
  undoImport: link(APP_ROUTES.importCompanies, WHY.data),
  // The built-in company list (CR-195): one tool reads its countries, kinds and companies.
  getCompanyDirectory: tool("read", "find_companies"),
  getCompanyDirectoryCountry: tool("read", "find_companies"),
  searchCompanyDirectory: tool("read", "find_companies"),
  // Fit scoring (T-049).
  listRejectedCompanies: read(),
  getCompanyFit: read(),
  moveBackCompany: write(screenOf(APP_ROUTES.company, "companyId"), { name: "move_back_company" }),
  // Contact finding (T-050).
  listContactEmails: read(),
  updateContact: write(APP_ROUTES.companies, { name: "update_contact" }),
  // Review (T-052): approving enrols contacts, a person's click; rejecting sends nothing (CR-125),
  // nor does improving the email first (CR-163), which still waits for that click.
  listReviewQueue: tool("read", "list_review_queue"),
  getReviewItem: read({ name: "get_review_item" }),
  editFirstEmail: write(REVIEW, { name: "improve_first_email" }),
  approveAngle: tool("link", "get_handoff_link"),
  rejectAngle: write(REVIEW, { group: action(REJECTION, "reject") }),
  undoRejection: write(REVIEW, { group: action(REJECTION, "undo") }),
  // First emails approved in groups (CR-185): each approval of a group is a person's click.
  listEmailGroups: read({ group: action(TASKS, "email_groups") }),
  getEmailGroup: read({ group: action(TASKS, "email_group") }),
  startEmailGroup: link(REVIEW, WHY.sends),
  approveEmailGroup: link(REVIEW, WHY.sends),
  stopEmailGroup: link(REVIEW, WHY.group),
  sendBackEmailGroup: link(REVIEW, WHY.group),
  undoEmailGroup: link(REVIEW, WHY.group),
  // Approving without reading (CR-241): the checklist is a person's to change; it starts email.
  getAutoApproval: read({ group: action(TASKS, "auto_approval") }),
  saveAutoApproval: link(APP_ROUTES.autoApproval, WHY.sends),
  takeBackAutoApprovals: link(APP_ROUTES.autoApproval, WHY.group),
  // Calibration and research (T-052, CR-121).
  getCalibration: read(),
  startCalibration: write(PERSONA, { group: action(CALIBRATION, "start"), credits: true }),
  markCalibrationCompany: write(PERSONA, { group: action(CALIBRATION, "mark_company") }),
  applyPersonaProposal: write(PERSONA, { group: action(PROPOSAL, "apply") }),
  dismissPersonaProposal: write(PERSONA, { group: action(PROPOSAL, "dismiss") }),
  getPersonaResearch: tool("read", "get_persona_research"),
  researchCompanies: tool("write", "research_companies"),
  stopPersonaResearch: write(PERSONA),
  // People added after their company's research (CR-175); each email still waits for Review.
  listNewPeople: read({ name: "list_new_people" }),
  writeFirstEmails: write(PERSONA),
  // Campaigns (T-053): launching and resuming start email.
  listCampaigns: tool("read", "list_campaigns"),
  createCampaign: tool("write", "create_campaign"),
  getCampaign: tool("read", "get_campaign"),
  updateCampaign: tool("write", "update_campaign"),
  launchCampaign: tool("link", "get_handoff_link"),
  pauseCampaign: tool("write", "pause_campaign"),
  resumeCampaign: tool("link", "get_handoff_link"),
  archiveCampaign: tool("write", "archive_campaign"),
  listCampaignEnrollments: read({ name: "list_campaign_contacts" }),
  countCampaignEnrollments: read({ name: "count_campaign_contacts" }),
  getProspectDirectory: read(),
  listDoNotContact: read(),
  importDoNotContact: write(DNC),
  removeDoNotContact: write(DNC),
  // CR-164: one person's address, for good and in every workspace.
  suppressPerson: write(DNC, { name: "never_email_person", destructive: true }),
  // Emails waiting for their mailbox's next free time (CR-202).
  listWaitingEmails: read(),
  // Everyone and where each stands (CR-204).
  listPeople: read(),
  countPlaces: read({ name: "count_people_and_companies" }),
  estimateSending: link(REVIEW, "the approve dialog shows it to the person who approves"),
  // Everyone's emails over time (CR-206).
  getSendSchedule: read({ name: "list_planned_emails" }),
  // Stuck sends (Needs a look): settled either way, a message is never sent again automatically.
  listStuckSends: read({ name: "list_stuck_messages" }),
  settleStuckSend: write(APP_ROUTES.campaigns, { name: "settle_stuck_message" }),
  // Results (T-054).
  getResults: tool("read", "get_results"),
  listResultThreads: read(),
  // Link and open tracking (T-058).
  listTrackingControls: read(),
  setCampaignTracking: write(screenOf(APP_ROUTES.campaign, "campaignId"), {
    group: action(TRACKING, "campaign"),
  }),
  setStepTracking: write(screenOf(APP_ROUTES.sequence, "sequenceId"), {
    group: action(TRACKING, "step"),
  }),
  getMessageTrackingActivity: read(),
});
