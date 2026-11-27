/**
 * Agent decisions (CR-122) for setting up and running outreach: offers,
 * personas, templates, sequences, companies, discovery, fit, contacts,
 * review, calibration and research, campaigns, sends, results and tracking.
 * What starts email (launch, resume, enrol, approve) is a person's click;
 * rejecting and undoing a rejection, settling a stuck message and taking a
 * domain off do-not-contact are an agent's too (CR-125).
 */
import { action, link, read, tool, write, WHY, type AgentDecision } from "./decision-kinds.ts";

const PERSONA = "/personas/{id}";
const REVIEW = "/review";
const DNC = "/campaigns/do-not-contact";
const REJECTION = {
  name: "reject_angle",
  title: "Reject a contact's angle, or undo your rejection",
};

export const OUTREACH_DECISIONS: Readonly<Record<string, AgentDecision>> = Object.freeze({
  // Offers (T-043).
  listOffers: tool("read", "list_offers"),
  createOffer: tool("write", "create_offer"),
  draftOffer: tool("write", "draft_offer_from_url"),
  getOffer: tool("read", "get_offer"),
  saveOfferVersion: tool("write", "update_offer"),
  addApprovedAnswer: write("/offers/{id}", { name: "add_offer_answer" }),
  removeApprovedAnswer: write("/offers/{id}", { name: "remove_offer_answer" }),
  // Archiving (CR-123, FLOW-9): hidden from lists, kept whole, refused while in use.
  archiveOffer: write("/offers/{id}"),
  restoreOffer: write("/offers/{id}"),
  archivePersona: write(PERSONA),
  restorePersona: write(PERSONA),
  archiveSequence: write("/sequences/{id}"),
  restoreSequence: write("/sequences/{id}"),
  archiveCompany: write("/companies/{id}"),
  restoreCompany: write("/companies/{id}"),
  // Personas and the persona builder (T-044, T-045).
  listPersonas: tool("read", "list_personas"),
  createPersona: tool("write", "create_persona"),
  getPersona: tool("read", "get_persona"),
  savePersonaVersion: tool("write", "update_persona"),
  getPersonaAgent: tool("read", "get_persona_builder"),
  resetPersonaAgent: write(PERSONA, { name: "reset_persona_builder" }),
  sendPersonaAgentMessage: tool("write", "message_persona_builder"),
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
  enrolContact: link("/sequences", WHY.sends),
  listEnrollments: read({ name: "list_sequence_contacts" }),
  stopEnrollment: write("/sequences", { name: "stop_sequence_contact" }),
  // Companies and imports (T-047).
  listCompanies: tool("read", "list_companies"),
  getCompany: tool("read", "get_company"),
  previewImport: tool("read", "preview_import"),
  runImport: tool("write", "import_companies"),
  listImports: tool("read", "list_imports"),
  getImport: read(),
  // Discovery (T-047): providers' keys are typed in the app.
  listDiscoveryProviders: tool("read", "list_discovery_providers"),
  saveDiscoveryKey: link("/settings/discovery", WHY.secret),
  removeDiscoveryKey: link("/settings/discovery", WHY.secret),
  searchDiscovery: tool("write", "search_discovery"),
  // Fit scoring (T-049).
  listRejectedCompanies: read(),
  getCompanyFit: read(),
  moveBackCompany: write("/companies/{companyId}", { name: "move_back_company" }),
  // Contact finding (T-050): finders' and verifiers' keys are typed in the app.
  listContactProviders: read(),
  saveContactProviderKey: link("/settings/contact-finding", WHY.secret),
  removeContactProviderKey: link("/settings/contact-finding", WHY.secret),
  listContactEmails: read(),
  // Review (T-052): approving enrols contacts, a person's click; rejecting sends nothing (CR-125).
  listReviewQueue: tool("read", "list_review_queue"),
  getReviewItem: read({ name: "get_review_item" }),
  approveAngle: tool("link", "get_handoff_link"),
  rejectAngle: write(REVIEW, { group: action(REJECTION, "reject") }),
  undoRejection: write(REVIEW, { group: action(REJECTION, "undo") }),
  // Calibration and research (T-052, CR-121).
  getCalibration: read(),
  startCalibration: write(PERSONA, { credits: true }),
  markCalibrationCompany: write(PERSONA),
  applyPersonaProposal: write(PERSONA),
  dismissPersonaProposal: write(PERSONA),
  getPersonaResearch: tool("read", "get_persona_research"),
  researchCompanies: tool("write", "research_companies"),
  stopPersonaResearch: write(PERSONA),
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
  getProspectDirectory: read(),
  listDoNotContact: read(),
  importDoNotContact: write(DNC),
  removeDoNotContact: write(DNC, { destructive: true }),
  // Stuck sends (Needs a look): settled either way, a message is never sent again automatically.
  listStuckSends: read({ name: "list_stuck_messages" }),
  settleStuckSend: write("/campaigns", { name: "settle_stuck_message" }),
  // Results (T-054).
  getResults: tool("read", "get_results"),
  listResultThreads: read(),
  // Link and open tracking (T-058).
  listTrackingControls: read(),
  setCampaignTracking: write("/campaigns/{campaignId}"),
  setStepTracking: write("/sequences/{sequenceId}"),
  getMessageTrackingActivity: read(),
  // CRM (T-062): its do-not-contact list, with the key the workspace saved.
  listCrms: read(),
  importCrmDoNotContact: write(DNC, { openWorld: true }),
});
