// Generated from apps/api/openapi.json by `pnpm --filter @ce/client generate`. Do not edit.
import { createMutationHook } from "../hooks/mutation-hook.ts";
import { createQueryHook } from "../hooks/query-hook.ts";

/** Record what was told to the company: a price, discount, term, promise or next step: `POST /v1/companies/{id}/account/commitments`, needs `threads.label`. */
export const useAddAccountCommitment = createMutationHook("addAccountCommitment");

/** Add a note to the company's account; reply drafts read the newest notes: `POST /v1/companies/{id}/account/notes`, needs `threads.label`. */
export const useAddAccountNote = createMutationHook("addAccountNote");

/** Record who introduced someone at the company, or whom they report to: `POST /v1/companies/{id}/account/relationships`, needs `threads.label`. */
export const useAddAccountRelationship = createMutationHook("addAccountRelationship");

/** Save an approved answer to an offer; reply drafts may cite it from now on: `POST /v1/offers/{id}/answers`, needs `offers.update`. */
export const useAddApprovedAnswer = createMutationHook("addApprovedAnswer");

/** Connect Cal.com or Calendly, so booked meetings are marked by themselves: `POST /v1/booking-connections`, needs `settings.update`, and a recent sign-in. */
export const useAddBookingConnection = createMutationHook("addBookingConnection");

/** Add a provider app every workspace may use: `POST /v1/provider-apps/instance`, needs `instance_settings.update`, and a recent sign-in. */
export const useAddInstanceProviderApp = createMutationHook("addInstanceProviderApp");

/** Add a provider app to this workspace: `POST /v1/provider-apps`, needs `settings.update`, and a recent sign-in. */
export const useAddProviderApp = createMutationHook("addProviderApp");

/** Add a sending domain and check its DNS records: `POST /v1/domains`, needs `settings.update`. */
export const useAddSendingDomain = createMutationHook("addSendingDomain");

/** Add a tracking domain as a custom hostname: `POST /v1/tracking-domains`, needs `settings.update`. */
export const useAddTrackingDomain = createMutationHook("addTrackingDomain");

/** Add a webhook endpoint: `POST /v1/webhook-endpoints`, needs `settings.update`, and a recent sign-in. */
export const useAddWebhookEndpoint = createMutationHook("addWebhookEndpoint");

/** Save the persona's next version with one proposed change: `POST /v1/personas/{id}/proposals/apply`, needs `offers.update`. */
export const useApplyPersonaProposal = createMutationHook("applyPersonaProposal");

/** Approve a contact's angle, edited or not, and enrol them in its persona's campaign: `POST /v1/review/{contactId}/approve`, needs `drafts.approve`. */
export const useApproveAngle = createMutationHook("approveAngle");

/** Approve a draft; it is sent in its thread when the undo window closes: `POST /v1/drafts/{id}/approve`, needs `drafts.approve`. */
export const useApproveDraft = createMutationHook("approveDraft");

/** Approve the rest of a group, once every email of its sample is approved: `POST /v1/email-groups/{id}/approve`, needs `drafts.approve`. */
export const useApproveEmailGroup = createMutationHook("approveEmailGroup");

/** Archive an attribute: its values are kept, and drafts and first emails stop reading them: `POST /v1/attributes/{attributeId}/archive`, needs `settings.update`. */
export const useArchiveAttribute = createMutationHook("archiveAttribute");

/** Archive a campaign: its enrolments stop, its companies are released, its results stay: `POST /v1/campaigns/{id}/archive`, needs `campaigns.launch`. */
export const useArchiveCampaign = createMutationHook("archiveCampaign");

/** Archive the company: hidden from lists (`?archived=true` shows it), kept whole; refused while in use: `POST /v1/companies/{id}/archive`, needs `campaigns.launch`. */
export const useArchiveCompany = createMutationHook("archiveCompany");

/** Archive a goal: no new offer takes it, and offers that name it keep it: `POST /v1/goals/{goal}/archive`, needs `offers.update`. */
export const useArchiveGoal = createMutationHook("archiveGoal");

/** Archive the offer: hidden from lists (`?archived=true` shows it), kept whole; refused while in use: `POST /v1/offers/{id}/archive`, needs `offers.update`. */
export const useArchiveOffer = createMutationHook("archiveOffer");

/** Archive the persona: hidden from lists (`?archived=true` shows it), kept whole; refused while in use: `POST /v1/personas/{id}/archive`, needs `offers.update`. */
export const useArchivePersona = createMutationHook("archivePersona");

/** Archive the sequence: hidden from lists (`?archived=true` shows it), kept whole; refused while in use: `POST /v1/sequences/{id}/archive`, needs `campaigns.launch`. */
export const useArchiveSequence = createMutationHook("archiveSequence");

/** Remove a site signal: research stops looking for it; what it saw is kept: `POST /v1/site-signals/{signalId}/archive`, needs `offers.update`. */
export const useArchiveSiteSignal = createMutationHook("archiveSiteSignal");

/** Set who works a shared mailbox's thread: `PUT /v1/threads/{id}/assignee`, needs `mailboxes.send_shared`. */
export const useAssignThread = createMutationHook("assignThread");

/** Provision BuildBase workspaces no webhook provisioned: `POST /v1/provisioning/backfill`, needs `instance_settings.update`, and a recent sign-in. */
export const useBackfillProvisioning = createMutationHook("backfillProvisioning");

/** Share or un-share a resource you own: `PUT /v1/resources/{type}/{id}/scope`, needs `resources.share`. */
export const useChangeResourceScope = createMutationHook("changeResourceScope");

/** Change a rule, switch it on or off, or remove it: `PATCH /v1/task-rules/{ruleId}`, needs `offers.update`. */
export const useChangeTaskRule = createMutationHook("changeTaskRule");

/** Change a task type, or switch it on or off: `PATCH /v1/task-types/{typeId}`, needs `offers.update`. */
export const useChangeTaskType = createMutationHook("changeTaskType");

/** Check a sending domain's MX, SPF, DKIM and DMARC records now: `POST /v1/domains/{id}/check`, needs `settings.update`. */
export const useCheckSendingDomain = createMutationHook("checkSendingDomain");

/** Check the stored pages of companies not checked for a site signal yet: `POST /v1/site-signals/{signalId}/check`, needs `offers.update`. */
export const useCheckSiteSignal = createMutationHook("checkSiteSignal");

/** Check the tracking domain's CNAME and certificate now: `POST /v1/tracking-domains/{id}/check`, needs `settings.update`. */
export const useCheckTrackingDomain = createMutationHook("checkTrackingDomain");

/** Clear one attribute of a company, contact or member: `DELETE /v1/attributes/values/{target}/{entityId}/{attributeId}`, needs `threads.label`. */
export const useClearAttributeValue = createMutationHook("clearAttributeValue");

/** Keep a suggested commitment: it becomes a commitment reply drafts stay consistent with: `POST /v1/companies/{id}/account/suggestions/{suggestionId}/confirm`, needs `threads.label`. */
export const useConfirmAccountSuggestion = createMutationHook("confirmAccountSuggestion");

/** Connect a mailbox with SMTP and IMAP: `POST /v1/mailboxes/smtp`, needs `mailboxes.connect`, and a recent sign-in. */
export const useConnectSmtpMailbox = createMutationHook("connectSmtpMailbox");

/** How many of the campaign's contacts are where, and which sends are stuck: `GET /v1/campaigns/{id}/enrollments/counts`, needs `resources.read`. */
export const useCountCampaignEnrollments = createQueryHook("countCampaignEnrollments");

/** How many people and companies are at each stage: `GET /v1/places/counts`, needs `resources.read`. */
export const useCountPlaces = createQueryHook("countPlaces");

/** Count the tasks in each group: `GET /v1/tasks/summary`, needs `resources.read`. */
export const useCountTasks = createQueryHook("countTasks");

/** Count the threads of each inbox filter: `GET /v1/threads/counts`, needs `threads.read_shared`. */
export const useCountThreads = createQueryHook("countThreads");

/** Make an API key for one role of the workspace: `POST /v1/api-keys`, needs `settings.update`, and a recent sign-in. */
export const useCreateApiKey = createMutationHook("createApiKey");

/** Define an attribute: its key, title, what it means, target and type: `POST /v1/attributes`, needs `settings.update`. */
export const useCreateAttribute = createMutationHook("createAttribute");

/** Create a draft campaign: offer, persona version, sequence, mailbox pool: `POST /v1/campaigns`, needs `campaigns.launch`. */
export const useCreateCampaign = createMutationHook("createCampaign");

/** Create an offer (its version 1), shared with the workspace: `POST /v1/offers`, needs `offers.update`. */
export const useCreateOffer = createMutationHook("createOffer");

/** Create a persona (its version 1), personal unless shared: `POST /v1/personas`, needs `offers.update`. */
export const useCreatePersona = createMutationHook("createPersona");

/** Create a sequence (its version 1): `POST /v1/sequences`, needs `campaigns.launch`. */
export const useCreateSequence = createMutationHook("createSequence");

/** Define a site signal: its name and the words or addresses to look for: `POST /v1/site-signals`, needs `offers.update`. */
export const useCreateSiteSignal = createMutationHook("createSiteSignal");

/** Add a task for the agents: `POST /v1/tasks`, needs `offers.update`. */
export const useCreateTask = createMutationHook("createTask");

/** Add a rule: when something happens, only if it fits, add these tasks: `POST /v1/task-rules`, needs `offers.update`. */
export const useCreateTaskRule = createMutationHook("createTaskRule");

/** Add a task type: its guide, its fields and its rules: `POST /v1/task-types`, needs `offers.update`. */
export const useCreateTaskType = createMutationHook("createTaskType");

/** Decide on a task: approve, ask for changes, reject, try again, take over or cancel: `POST /v1/tasks/{taskId}/decision`, needs `drafts.approve`. */
export const useDecideTask = createMutationHook("decideTask");

/** Delete a person everywhere in the workspace, keeping only their suppression hash: `POST /v1/people/delete`, needs `data.export`, and a recent sign-in. */
export const useDeletePerson = createMutationHook("deletePerson");

/** Discard a draft; nothing is sent: `POST /v1/drafts/{id}/discard`, needs `drafts.approve`. */
export const useDiscardDraft = createMutationHook("discardDraft");

/** Dismiss a suggested commitment: it is never used, nor suggested again: `POST /v1/companies/{id}/account/suggestions/{suggestionId}/dismiss`, needs `threads.label`. */
export const useDismissAccountSuggestion = createMutationHook("dismissAccountSuggestion");

/** Dismiss a dead letter: its event is not sent again: `DELETE /v1/dead-letters/{id}`, needs `dead_letters.replay`. */
export const useDismissDeadLetter = createMutationHook("dismissDeadLetter");

/** Dismiss a proposed persona change; it is not proposed again: `POST /v1/personas/{id}/proposals/dismiss`, needs `offers.update`. */
export const useDismissPersonaProposal = createMutationHook("dismissPersonaProposal");

/** Download a zip of a ready export (JSON Lines files per table; manifest.json in the last one): `GET /v1/exports/{id}/file`, needs `data.export`, and a recent sign-in. */
export const useDownloadExport = createQueryHook("downloadExport");

/** Replace a draft's text with your own; it is ready for approval: `PUT /v1/drafts/{id}/body`, needs `drafts.approve`. */
export const useEditDraft = createMutationHook("editDraft");

/** Improve a first email that waits for approval: `PUT /v1/review/{contactId}/email`, needs `drafts.approve`. */
export const useEditFirstEmail = createMutationHook("editFirstEmail");

/** Change what an unfinished task says, its priority or its due time: `PATCH /v1/tasks/{taskId}`, needs `offers.update`. */
export const useEditTask = createMutationHook("editTask");

/** Enrol a contact by email address; its first step waits for the send window: `POST /v1/sequences/{id}/enrollments`, needs `campaigns.launch`. */
export const useEnrolContact = createMutationHook("enrolContact");

/** How long the first emails of a batch would take: `GET /v1/send-queue/estimate`, needs `resources.read`. */
export const useEstimateSending = createQueryHook("estimateSending");

/** Finish a task yourself with your own result: `POST /v1/tasks/{taskId}/finish`, needs `drafts.approve`. */
export const useFinishTask = createMutationHook("finishTask");

/** Forget the Cloudflare API token: `DELETE /v1/domains/cloudflare-token`, needs `settings.update`, and a recent sign-in. */
export const useForgetCloudflareToken = createMutationHook("forgetCloudflareToken");

/** Disconnect Cloudflare for SaaS: forget the token and the zone: `DELETE /v1/tracking-domains/setup`, needs `instance_settings.update`, and a recent sign-in. */
export const useForgetTrackingDomainsSetup = createMutationHook("forgetTrackingDomainsSetup");

/** What we have told a company: commitments, notes, people, conversations and attributes: `GET /v1/companies/{id}/account`, needs `resources.read`. */
export const useGetAccount = createQueryHook("getAccount");

/** The MCP URL and whether agents can sign in to it: `GET /v1/mcp/connection`, needs `resources.read`. */
export const useGetAgentConnection = createQueryHook("getAgentConnection");

/** Read a company's, contact's or member's attributes, set or not: `GET /v1/attributes/values/{target}/{entityId}`, needs `resources.read`. */
export const useGetAttributeValues = createQueryHook("getAttributeValues");

/** The checklist by which first emails are approved automatically: `GET /v1/auto-approval`, needs `resources.read`. */
export const useGetAutoApproval = createQueryHook("getAutoApproval");

/** A persona's calibration sample with marks, and its proposed changes: `GET /v1/personas/{id}/calibration`, needs `resources.read`. */
export const useGetCalibration = createQueryHook("getCalibration");

/** A campaign with its pool, A/B subjects, footer and launch checks: `GET /v1/campaigns/{id}`, needs `resources.read`. */
export const useGetCampaign = createQueryHook("getCampaign");

/** One company and the people known there: `GET /v1/companies/{id}`, needs `resources.read`. */
export const useGetCompany = createQueryHook("getCompany");

/** The built-in company list: whether there is one, and its countries: `GET /v1/company-directory`, needs `resources.read`. */
export const useGetCompanyDirectory = createQueryHook("getCompanyDirectory");

/** A country's kinds of business and regions in the company list: `GET /v1/company-directory/{country}`, needs `resources.read`. */
export const useGetCompanyDirectoryCountry = createQueryHook("getCompanyDirectoryCountry");

/** Where one company stands for a persona (by default, the one last scored): `GET /v1/fit/{companyId}`, needs `resources.read`. */
export const useGetCompanyFit = createQueryHook("getCompanyFit");

/** Who said what to whom at a company, newest first: `GET /v1/companies/{id}/timeline`, needs `resources.read`. */
export const useGetCompanyTimeline = createQueryHook("getCompanyTimeline");

/** Runtime config for the app: `GET /config.json`, public. */
export const useGetConfig = createQueryHook("getConfig");

/** Read every setup section of this instance: `GET /v1/deployment`, needs `instance_settings.read`. */
export const useGetDeployment = createQueryHook("getDeployment");

/** Read a reply draft: `GET /v1/drafts/{id}`, needs `threads.read_shared`. */
export const useGetDraft = createQueryHook("getDraft");

/** A group of first emails: its sample, and what is left to do: `GET /v1/email-groups/{id}`, needs `resources.read`. */
export const useGetEmailGroup = createQueryHook("getEmailGroup");

/** One event, its handlers and its follow-ups: `GET /v1/events/{id}`, needs `events.read`. */
export const useGetEvent = createQueryHook("getEvent");

/** The events in one file of older events: `GET /v1/events/archives/{id}`, needs `events.read`. */
export const useGetEventArchive = createQueryHook("getEventArchive");

/** Where an export stands: `GET /v1/exports/{id}`, needs `data.export`. */
export const useGetExport = createQueryHook("getExport");

/** Liveness check, with setup and vault status: `GET /health`, public. */
export const useGetHealth = createQueryHook("getHealth");

/** One import and the rows it skipped: `GET /v1/imports/{id}`, needs `resources.read`. */
export const useGetImport = createQueryHook("getImport");

/** Read a settings section's instance value: `GET /v1/settings/{section}/instance`, needs `instance_settings.read`. */
export const useGetInstanceSetting = createQueryHook("getInstanceSetting");

/** What a mailbox may be connected through: `GET /v1/mailboxes/connect-options`, needs `mailboxes.connect`. */
export const useGetMailboxConnectOptions = createQueryHook("getMailboxConnectOptions");

/** Every mailbox's health and sending today: `GET /v1/mailboxes/health`, needs `resources.read`. */
export const useGetMailboxHealth = createQueryHook("getMailboxHealth");

/** A sent message's opens and clicks, labelled machine or person: `GET /v1/tracking/messages/{messageId}/activity`, needs `resources.read`. */
export const useGetMessageTrackingActivity = createQueryHook("getMessageTrackingActivity");

/** An offer at its current (or a named) version, with its approved answers: `GET /v1/offers/{id}`, needs `resources.read`. */
export const useGetOffer = createQueryHook("getOffer");

/** This API's OpenAPI document: `GET /openapi.json`, public. */
export const useGetOpenApiDocument = createQueryHook("getOpenApiDocument");

/** A persona at its current (or a named) version: `GET /v1/personas/{id}`, needs `resources.read`. */
export const useGetPersona = createQueryHook("getPersona");

/** How many companies wait for research for the persona, and its latest research request: `GET /v1/personas/{id}/research`, needs `resources.read`. */
export const useGetPersonaResearch = createQueryHook("getPersonaResearch");

/** Names of contacts and companies by id, and the campaign holding each company: `GET /v1/campaigns/directory`, needs `resources.read`. */
export const useGetProspectDirectory = createQueryHook("getProspectDirectory");

/** Reply rates by persona, angle, step, mailbox and writer, and drafts sent unedited: `GET /v1/results`, needs `resources.read`. */
export const useGetResults = createQueryHook("getResults");

/** A contact's angle: the first email, its numbered claims and their sources: `GET /v1/review/{contactId}`, needs `resources.read`. */
export const useGetReviewItem = createQueryHook("getReviewItem");

/** Everyone in a running sequence, with the emails that left and those to come: `GET /v1/send-queue/schedule`, needs `resources.read`. */
export const useGetSendSchedule = createQueryHook("getSendSchedule");

/** A sequence with the steps of its current (or a named) version: `GET /v1/sequences/{id}`, needs `resources.read`. */
export const useGetSequence = createQueryHook("getSequence");

/** Read a settings section for this workspace: `GET /v1/settings/{section}`, needs `settings.read`. */
export const useGetSetting = createQueryHook("getSetting");

/** Where first-run setup stands, without the setup code: `GET /v1/setup/status`, public. */
export const useGetSetupStatus = createQueryHook("getSetupStatus");

/** Read a task: its details, its result so far and its history: `GET /v1/tasks/{taskId}`, needs `resources.read`. */
export const useGetTask = createQueryHook("getTask");

/** Read a thread: its messages and its triage label: `GET /v1/threads/{id}`, needs `threads.read_shared`. */
export const useGetThread = createQueryHook("getThread");

/** Read a thread's newest reply draft: `GET /v1/drafts`, needs `threads.read_shared`. */
export const useGetThreadDraft = createQueryHook("getThreadDraft");

/** Read the instance's Cloudflare for SaaS setup for tracking domains: `GET /v1/tracking-domains/setup`, needs `instance_settings.read`. */
export const useGetTrackingDomainsSetup = createQueryHook("getTrackingDomainsSetup");

/** Give a task back, saying why: `POST /v1/tasks/{taskId}/give-back`, needs `offers.update`. */
export const useGiveBackTask = createMutationHook("giveBackTask");

/** Keep a task you are still working on: `POST /v1/tasks/{taskId}/hold`, needs `offers.update`. */
export const useHoldTask = createMutationHook("holdTask");

/** Add do-not-contact domains from a CSV (such as a CRM's export): `POST /v1/campaigns/do-not-contact/import`, needs `campaigns.launch`. */
export const useImportDoNotContact = createMutationHook("importDoNotContact");

/** Ask an agent to suggest a change to a task type: `POST /v1/task-types/{typeId}/improve`, needs `offers.update`. */
export const useImproveTaskType = createMutationHook("improveTaskType");

/** Get a one-time ticket to open the inbox's live updates: `POST /v1/live/tickets`, needs `threads.read_shared`. */
export const useIssueLiveTicket = createMutationHook("issueLiveTicket");

/** Launch a draft campaign once its mailboxes, domains and footer pass the checks: `POST /v1/campaigns/{id}/launch`, needs `campaigns.launch`. */
export const useLaunchCampaign = createMutationHook("launchCampaign");

/** Limit an agent to some types of task: `PUT /v1/task-agents/{agentId}/types`, needs `drafts.approve`. */
export const useLimitTaskAgent = createMutationHook("limitTaskAgent");

/** List the commitments suggested from messages we sent that wait for a person: `GET /v1/companies/{id}/account/suggestions`, needs `resources.read`. */
export const useListAccountSuggestions = createQueryHook("listAccountSuggestions");

/** List the workspace's API keys and the roles a new key may take: `GET /v1/api-keys`, needs `settings.update`. */
export const useListApiKeys = createQueryHook("listApiKeys");

/** List the attributes the workspace records about companies, contacts and members: `GET /v1/attributes`, needs `resources.read`. */
export const useListAttributes = createQueryHook("listAttributes");

/** List the workspace's Cal.com and Calendly connections: `GET /v1/booking-connections`, needs `settings.read`. */
export const useListBookingConnections = createQueryHook("listBookingConnections");

/** The campaign's enrolments, newest first: `GET /v1/campaigns/{id}/enrollments`, needs `resources.read`. */
export const useListCampaignEnrollments = createQueryHook("listCampaignEnrollments");

/** The workspace's campaigns, newest first: `GET /v1/campaigns`, needs `resources.read`. */
export const useListCampaigns = createQueryHook("listCampaigns");

/** The workspace's companies, newest first, optionally by site signal or a saved detail: `GET /v1/companies`, needs `resources.read`. */
export const useListCompanies = createQueryHook("listCompanies");

/** A company's people's addresses, with where each came from and its last check: `GET /v1/contacts/emails`, needs `resources.read`. */
export const useListContactEmails = createQueryHook("listContactEmails");

/** List the workspace's dead letters: `GET /v1/dead-letters`, needs `events.read`. */
export const useListDeadLetters = createQueryHook("listDeadLetters");

/** The workspace's do-not-contact domains, in domain order: `GET /v1/campaigns/do-not-contact`, needs `resources.read`. */
export const useListDoNotContact = createQueryHook("listDoNotContact");

/** List a draft's versions, newest first: `GET /v1/drafts/{id}/versions`, needs `threads.read_shared`. */
export const useListDraftVersions = createQueryHook("listDraftVersions");

/** First emails that can be approved together, and the newest groups: `GET /v1/email-groups`, needs `resources.read`. */
export const useListEmailGroups = createQueryHook("listEmailGroups");

/** A sequence's enrolments, newest first: `GET /v1/sequences/{id}/enrollments`, needs `resources.read`. */
export const useListEnrollments = createQueryHook("listEnrollments");

/** Files of older events that left the live event log: `GET /v1/events/archives`, needs `events.read`. */
export const useListEventArchives = createQueryHook("listEventArchives");

/** Search the workspace's events: `GET /v1/events`, needs `events.read`. */
export const useListEvents = createQueryHook("listEvents");

/** The workspace's latest exports, newest first (at most EXPORTS_LISTED): `GET /v1/exports`, needs `data.export`. */
export const useListExports = createQueryHook("listExports");

/** The goals an offer can have: the ready-made ones and the workspace's own: `GET /v1/goals`, needs `resources.read`. */
export const useListGoals = createQueryHook("listGoals");

/** The workspace's latest imports, newest first: `GET /v1/imports`, needs `resources.read`. */
export const useListImports = createQueryHook("listImports");

/** List the instance's provider apps: `GET /v1/provider-apps/instance`, needs `instance_settings.read`. */
export const useListInstanceProviderApps = createQueryHook("listInstanceProviderApps");

/** The persona templates every workspace may start from: `GET /v1/template-library/personas`, needs `resources.read`. */
export const useListLibraryPersonas = createQueryHook("listLibraryPersonas");

/** The sequence templates every workspace may start from: `GET /v1/template-library/sequences`, needs `resources.read`. */
export const useListLibrarySequences = createQueryHook("listLibrarySequences");

/** List the mailboxes you connected and the ones shared with the workspace: `GET /v1/mailboxes`, needs `resources.read`. */
export const useListMailboxes = createQueryHook("listMailboxes");

/** People added to companies after their research, who have no first email yet: `GET /v1/personas/{id}/new-people`, needs `resources.read`. */
export const useListNewPeople = createQueryHook("listNewPeople");

/** The workspace's offers, newest first: `GET /v1/offers`, needs `resources.read`. */
export const useListOffers = createQueryHook("listOffers");

/** List the items of members who left, waiting for a new owner: `GET /v1/ownership/transfers`, needs `ownership.manage`. */
export const useListPendingTransfers = createQueryHook("listPendingTransfers");

/** Everyone the workspace knows, newest first, with where each stands and why: `GET /v1/places`, needs `resources.read`. */
export const useListPeople = createQueryHook("listPeople");

/** The personas you may see: your own and the shared ones: `GET /v1/personas`, needs `resources.read`. */
export const useListPersonas = createQueryHook("listPersonas");

/** Where a mailbox's placement tests landed: `GET /v1/mailboxes/{id}/placement-tests`, needs `resources.read`. */
export const useListPlacementTests = createQueryHook("listPlacementTests");

/** List the provider apps this workspace may use: `GET /v1/provider-apps`, needs `settings.read`. */
export const useListProviderApps = createQueryHook("listProviderApps");

/** The companies fit scoring rejected, newest first, each with its reason: `GET /v1/fit/rejected`, needs `resources.read`. */
export const useListRejectedCompanies = createQueryHook("listRejectedCompanies");

/** List the resources of a kind you may see: `GET /v1/resources`, needs `resources.read`. */
export const useListResources = createQueryHook("listResources");

/** The threads behind one result, newest first: `GET /v1/results/threads`, needs `threads.read_shared`. */
export const useListResultThreads = createQueryHook("listResultThreads");

/** Researched contacts waiting for review, the best-fitting companies first: `GET /v1/review`, needs `resources.read`. */
export const useListReviewQueue = createQueryHook("listReviewQueue");

/** List your saved inbox views: `GET /v1/saved-views`, needs `threads.read_shared`. */
export const useListSavedViews = createQueryHook("listSavedViews");

/** Each mailbox's sender details: `GET /v1/mailboxes/sender-details`, needs `resources.read`. */
export const useListSenderDetails = createQueryHook("listSenderDetails");

/** List the workspace's sending domains and their DNS checks: `GET /v1/domains`, needs `settings.read`. */
export const useListSendingDomains = createQueryHook("listSendingDomains");

/** The workspace's sequences, newest first: `GET /v1/sequences`, needs `resources.read`. */
export const useListSequences = createQueryHook("listSequences");

/** Your email signature, and each mailbox's: `GET /v1/mailboxes/signatures`, needs `resources.read`. */
export const useListSignatures = createQueryHook("listSignatures");

/** List the site signals the workspace defined for its own product: `GET /v1/site-signals`, needs `resources.read`. */
export const useListSiteSignals = createQueryHook("listSiteSignals");

/** Messages stuck in sending (Needs a look) in a thread or under some idempotency keys: `GET /v1/sends/stuck`, needs `threads.read_shared`. */
export const useListStuckSends = createQueryHook("listStuckSends");

/** See the agents at work: what each does now, and what is paused: `GET /v1/task-agents`, needs `resources.read`. */
export const useListTaskAgents = createQueryHook("listTaskAgents");

/** List the rules that add tasks: when, only if and do: `GET /v1/task-rules`, needs `resources.read`. */
export const useListTaskRules = createQueryHook("listTaskRules");

/** List a task type's versions with how their tasks turned out: `GET /v1/task-types/{typeId}/versions`, needs `resources.read`. */
export const useListTaskTypeVersions = createQueryHook("listTaskTypeVersions");

/** List the task types: what each asks for, returns and needs: `GET /v1/task-types`, needs `resources.read`. */
export const useListTaskTypes = createQueryHook("listTaskTypes");

/** List tasks: what needs you, is in progress, waits or is done: `GET /v1/tasks`, needs `resources.read`. */
export const useListTasks = createQueryHook("listTasks");

/** List the threads of the mailboxes you may read, newest first: `GET /v1/threads`, needs `threads.read_shared`. */
export const useListThreads = createQueryHook("listThreads");

/** List the tracking controls of the workspace's campaigns and of its sequences' current steps: `GET /v1/tracking/controls`, needs `resources.read`. */
export const useListTrackingControls = createQueryHook("listTrackingControls");

/** List the workspace's tracking domains and the CNAME record each needs: `GET /v1/tracking-domains`, needs `settings.read`. */
export const useListTrackingDomains = createQueryHook("listTrackingDomains");

/** Sequence emails that are due and not sent yet, soonest first: `GET /v1/send-queue`, needs `resources.read`. */
export const useListWaitingEmails = createQueryHook("listWaitingEmails");

/** List the drafts waiting for approval in shared mailboxes: `GET /v1/drafts/waiting`, needs `drafts.approve_shared`. */
export const useListWaitingSharedDrafts = createQueryHook("listWaitingSharedDrafts");

/** List an endpoint's deliveries, newest first: `GET /v1/webhook-endpoints/{id}/deliveries`, needs `settings.update`. */
export const useListWebhookDeliveries = createQueryHook("listWebhookDeliveries");

/** List the workspace's webhook endpoints and the event types offered: `GET /v1/webhook-endpoints`, needs `settings.update`. */
export const useListWebhookEndpoints = createQueryHook("listWebhookEndpoints");

/** What came of outreach, and what is still waited for, newest first: `GET /v1/wins`, needs `resources.read`. */
export const useListWins = createQueryHook("listWins");

/** Mark a calibration sample company a fit or not a fit: `PUT /v1/personas/{id}/calibration/marks/{companyId}`, needs `offers.update`. */
export const useMarkCalibrationCompany = createMutationHook("markCalibrationCompany");

/** Move a rejected company back: accepted by a person, its reason kept: `POST /v1/fit/{companyId}/move-back`, needs `campaigns.launch`. */
export const useMoveBackCompany = createMutationHook("moveBackCompany");

/** Pause a campaign: every enrolment waits where it is: `POST /v1/campaigns/{id}/pause`, needs `campaigns.launch`. */
export const usePauseCampaign = createMutationHook("pauseCampaign");

/** Pause a mailbox's sends: `POST /v1/mailboxes/{id}/pause`, needs `mailboxes.connect`. */
export const usePauseMailboxSends = createMutationHook("pauseMailboxSends");

/** Pause or resume one agent, a person's agents, a type of task, or everything: `POST /v1/task-agents/pause`, needs `drafts.approve`. */
export const usePauseTaskAgents = createMutationHook("pauseTaskAgents");

/** Pick the intent of a thread's newest reply: `PUT /v1/threads/{id}/intent`, needs `threads.label`. */
export const usePickThreadIntent = createMutationHook("pickThreadIntent");

/** What an import would add and skip, with reasons; nothing is saved: `POST /v1/imports/preview`, needs `campaigns.launch`. */
export const usePreviewImport = createMutationHook("previewImport");

/** Read what you may do in this workspace: `GET /v1/auth/access`, public. */
export const useReadAccess = createQueryHook("readAccess");

/** Read the signed-in session: `GET /v1/auth/session`, public. */
export const useReadSession = createQueryHook("readSession");

/** Receive a booking from Cal.com or Calendly: `POST /v1/webhooks/bookings/{workspaceId}/{connectionId}`, public. */
export const useReceiveBooking = createMutationHook("receiveBooking");

/** Receive a signed BuildBase webhook: `POST /v1/webhooks/buildbase`, public. */
export const useReceiveBuildBaseWebhook = createMutationHook("receiveBuildBaseWebhook");

/** Receive a Gmail push from Pub/Sub: `POST /v1/webhooks/gmail/{account}/{providerAppId}`, public. */
export const useReceiveGmailPush = createMutationHook("receiveGmailPush");

/** Record that a person or company did what a goal wants, or ask to look for it: `POST /v1/wins`, needs `threads.label`. */
export const useRecordWin = createMutationHook("recordWin");

/** Reject a contact's angle with a reason from the fixed list: `POST /v1/review/{contactId}/reject`, needs `drafts.approve`. */
export const useRejectAngle = createMutationHook("rejectAngle");

/** Remove a commitment; reply drafts stop using it: `DELETE /v1/companies/{id}/account/commitments/{commitmentId}`, needs `threads.label`. */
export const useRemoveAccountCommitment = createMutationHook("removeAccountCommitment");

/** Remove a colleague someone named who is not a contact yet: `DELETE /v1/companies/{id}/account/introductions/{introducedBy}/{name}`, needs `threads.label`. */
export const useRemoveAccountIntroduction = createMutationHook("removeAccountIntroduction");

/** Remove a note and its versions: `DELETE /v1/companies/{id}/account/notes/{noteId}`, needs `threads.label`. */
export const useRemoveAccountNote = createMutationHook("removeAccountNote");

/** Remove a relationship between two people at the company: `DELETE /v1/companies/{id}/account/relationships/{relationshipId}`, needs `threads.label`. */
export const useRemoveAccountRelationship = createMutationHook("removeAccountRelationship");

/** Remove an approved answer; reply drafts stop using it: `DELETE /v1/offers/{id}/answers/{number}`, needs `offers.update`. */
export const useRemoveApprovedAnswer = createMutationHook("removeApprovedAnswer");

/** Remove a booking connection and its secrets: `DELETE /v1/booking-connections/{id}`, needs `settings.update`. */
export const useRemoveBookingConnection = createMutationHook("removeBookingConnection");

/** Remove the agent client; agents cannot sign in until one is saved again: `DELETE /v1/deployment/agent-client`, needs `instance_settings.update`, and a recent sign-in. */
export const useRemoveDeploymentAgentClient = createMutationHook("removeDeploymentAgentClient");

/** Take a domain off the do-not-contact list: `DELETE /v1/campaigns/do-not-contact/{domain}`, needs `campaigns.launch`. */
export const useRemoveDoNotContact = createMutationHook("removeDoNotContact");

/** Remove a mailbox you connected: `DELETE /v1/mailboxes/{id}`, needs `mailboxes.connect`, and a recent sign-in. */
export const useRemoveMailbox = createMutationHook("removeMailbox");

/** Remove one of your saved inbox views: `DELETE /v1/saved-views/{name}`, needs `threads.read_shared`. */
export const useRemoveSavedView = createMutationHook("removeSavedView");

/** Remove a sending domain: `DELETE /v1/domains/{id}`, needs `settings.update`. */
export const useRemoveSendingDomain = createMutationHook("removeSendingDomain");

/** Remove a tracking domain and its custom hostname: `DELETE /v1/tracking-domains/{id}`, needs `settings.update`. */
export const useRemoveTrackingDomain = createMutationHook("removeTrackingDomain");

/** Remove a webhook endpoint, its secret and its delivery log: `DELETE /v1/webhook-endpoints/{id}`, needs `settings.update`. */
export const useRemoveWebhookEndpoint = createMutationHook("removeWebhookEndpoint");

/** Replay a dead letter: `POST /v1/dead-letters/{id}/replay`, needs `dead_letters.replay`. */
export const useReplayDeadLetter = createMutationHook("replayDeadLetter");

/** Send a delivery again now, with the same event id and body: `POST /v1/webhook-endpoints/{id}/deliveries/{deliveryId}/replay`, needs `settings.update`. */
export const useReplayWebhookDelivery = createMutationHook("replayWebhookDelivery");

/** Export every table of the workspace to zips in R2: `POST /v1/exports`, needs `data.export`, and a recent sign-in. */
export const useRequestExport = createMutationHook("requestExport");

/** Re-read old account memory with today's rules: `POST /v1/companies/account-memory/reread`, needs `settings.update`. */
export const useRereadAccountMemory = createMutationHook("rereadAccountMemory");

/** Research companies for the persona's current version, a few at a time: `POST /v1/personas/{id}/research`, needs `offers.update`. */
export const useResearchCompanies = createMutationHook("researchCompanies");

/** Restore an archived attribute, with the values it had: `POST /v1/attributes/{attributeId}/restore`, needs `settings.update`. */
export const useRestoreAttribute = createMutationHook("restoreAttribute");

/** Restore an archived company to the lists: `POST /v1/companies/{id}/restore`, needs `campaigns.launch`. */
export const useRestoreCompany = createMutationHook("restoreCompany");

/** Restore an archived goal: `POST /v1/goals/{goal}/restore`, needs `offers.update`. */
export const useRestoreGoal = createMutationHook("restoreGoal");

/** Restore an archived offer to the lists: `POST /v1/offers/{id}/restore`, needs `offers.update`. */
export const useRestoreOffer = createMutationHook("restoreOffer");

/** Restore an archived persona to the lists: `POST /v1/personas/{id}/restore`, needs `offers.update`. */
export const useRestorePersona = createMutationHook("restorePersona");

/** Restore an archived sequence to the lists: `POST /v1/sequences/{id}/restore`, needs `campaigns.launch`. */
export const useRestoreSequence = createMutationHook("restoreSequence");

/** Resume a paused campaign: every enrolment goes on from where it waited: `POST /v1/campaigns/{id}/resume`, needs `campaigns.launch`. */
export const useResumeCampaign = createMutationHook("resumeCampaign");

/** Resume a paused mailbox: `POST /v1/mailboxes/{id}/resume`, needs `mailboxes.connect`. */
export const useResumeMailboxSends = createMutationHook("resumeMailboxSends");

/** Revoke an API key; it stops working at once: `DELETE /v1/api-keys/{id}`, needs `settings.update`. */
export const useRevokeApiKey = createMutationHook("revokeApiKey");

/** Have the draft written again following your instruction: `POST /v1/drafts/{id}/rewrite`, needs `drafts.approve`. */
export const useRewriteDraft = createMutationHook("rewriteDraft");

/** Test one setup section: `POST /v1/deployment/checks/{check}`, needs `instance_settings.read`. */
export const useRunDeploymentCheck = createMutationHook("runDeploymentCheck");

/** Import companies and people from a CSV or a domain list: `POST /v1/imports`, needs `campaigns.launch`. */
export const useRunImport = createMutationHook("runImport");

/** Change the checklist, or turn automatic approval on or off: `PUT /v1/auto-approval`, needs `settings.update`. */
export const useSaveAutoApproval = createMutationHook("saveAutoApproval");

/** Set a mailbox's own bounce limits: `PUT /v1/mailboxes/{id}/bounce-limits`, needs `settings.update`. */
export const useSaveBounceLimits = createMutationHook("saveBounceLimits");

/** Save BuildBase's webhook signing secret: `PUT /v1/webhooks/buildbase/secret`, needs `instance_settings.update`, and a recent sign-in. */
export const useSaveBuildBaseWebhookSecret = createMutationHook("saveBuildBaseWebhookSecret");

/** Save the Cloudflare API token that writes DNS records: `PUT /v1/domains/cloudflare-token`, needs `settings.update`, and a recent sign-in. */
export const useSaveCloudflareToken = createMutationHook("saveCloudflareToken");

/** Save the BuildBase auth client AI agents sign in with: `PUT /v1/deployment/agent-client`, needs `instance_settings.update`, and a recent sign-in. */
export const useSaveDeploymentAgentClient = createMutationHook("saveDeploymentAgentClient");

/** Test and change BuildBase's details after setup: `PUT /v1/deployment/buildbase`, needs `instance_settings.update`, and a recent sign-in. */
export const useSaveDeploymentBuildBase = createMutationHook("saveDeploymentBuildBase");

/** Make a goal, or change the one with this key: `PUT /v1/goals/{goal}`, needs `offers.update`. */
export const useSaveGoal = createMutationHook("saveGoal");

/** Save a new version of an offer; earlier versions stay readable: `PUT /v1/offers/{id}`, needs `offers.update`. */
export const useSaveOfferVersion = createMutationHook("saveOfferVersion");

/** Save a new version of a persona; saved versions never change: `PUT /v1/personas/{id}`, needs `offers.update`. */
export const useSavePersonaVersion = createMutationHook("savePersonaVersion");

/** Save an inbox view under a name, replacing one of the same name: `PUT /v1/saved-views/{name}`, needs `threads.read_shared`. */
export const useSaveSavedView = createMutationHook("saveSavedView");

/** Save a mailbox's sender details: `PUT /v1/mailboxes/{id}/sender-details`, needs `mailboxes.connect`. */
export const useSaveSenderDetails = createMutationHook("saveSenderDetails");

/** Save a new version of a sequence; running enrolments keep theirs: `PUT /v1/sequences/{id}`, needs `campaigns.launch`. */
export const useSaveSequenceVersion = createMutationHook("saveSequenceVersion");

/** Save the origins the app is served from: `PUT /v1/setup/app-origins`, public. */
export const useSaveSetupAppOrigins = createMutationHook("saveSetupAppOrigins");

/** Test and save BuildBase details: `POST /v1/setup/buildbase`, public. */
export const useSaveSetupBuildBase = createMutationHook("saveSetupBuildBase");

/** Save an email signature: `PUT /v1/mailboxes/signatures`, needs `mailboxes.connect`. */
export const useSaveSignature = createMutationHook("saveSignature");

/** Connect the Cloudflare for SaaS zone that carries tracking domains: `PUT /v1/tracking-domains/setup`, needs `instance_settings.update`, and a recent sign-in. */
export const useSaveTrackingDomainsSetup = createMutationHook("saveTrackingDomainsSetup");

/** Find companies in the company list by kind, region, town, name and size: `GET /v1/company-directory/{country}/companies`, needs `resources.read`. */
export const useSearchCompanyDirectory = createQueryHook("searchCompanyDirectory");

/** Search the threads of the mailboxes you may read: `GET /v1/search`, needs `threads.read_shared`. */
export const useSearchThreads = createQueryHook("searchThreads");

/** Give the waiting emails of a stopped group back to the agents, to be written again: `POST /v1/email-groups/{id}/send-back`, needs `drafts.approve`. */
export const useSendBackEmailGroup = createMutationHook("sendBackEmailGroup");

/** Send a task's result, or save a part of it: `POST /v1/tasks/{taskId}/result`, needs `offers.update`. */
export const useSendTaskResult = createMutationHook("sendTaskResult");

/** Email yourself a test from a mailbox: `POST /v1/mailboxes/{id}/test-email`, needs `mailboxes.connect`. */
export const useSendTestEmail = createMutationHook("sendTestEmail");

/** Set one attribute of a company, contact or member; reply drafts and first emails read it: `PUT /v1/attributes/values/{target}/{entityId}/{attributeId}`, needs `threads.label`. */
export const useSetAttributeValue = createMutationHook("setAttributeValue");

/** Set whether a campaign's emails track opens and clicks, and links never tracked: `PUT /v1/tracking/controls/campaigns/{campaignId}`, needs `campaigns.launch`. */
export const useSetCampaignTracking = createMutationHook("setCampaignTracking");

/** Set whether one step of a sequence tracks opens and clicks, and links never tracked: `PUT /v1/tracking/controls/sequences/{sequenceId}/steps/{position}`, needs `campaigns.launch`. */
export const useSetStepTracking = createMutationHook("setStepTracking");

/** Mark a stuck message sent or failed; it is never sent again automatically: `POST /v1/sends/{id}/settle`, needs `campaigns.launch`. */
export const useSettleStuckSend = createMutationHook("settleStuckSend");

/** Sign out: `POST /v1/auth/signout`, public. */
export const useSignOut = createMutationHook("signOut");

/** Research a sample of the workspace's companies for the persona's current version: `POST /v1/personas/{id}/calibration`, needs `offers.update`. */
export const useStartCalibration = createMutationHook("startCalibration");

/** Group a campaign's waiting first emails, to approve them by reading a sample: `POST /v1/email-groups`, needs `drafts.approve`. */
export const useStartEmailGroup = createMutationHook("startEmailGroup");

/** Copy a persona template into the workspace as your own personal persona: `POST /v1/template-library/personas/{id}/start`, needs `offers.update`. */
export const useStartLibraryPersona = createMutationHook("startLibraryPersona");

/** Copy a sequence template into the workspace as a new sequence of yours: `POST /v1/template-library/sequences/{id}/start`, needs `campaigns.launch`. */
export const useStartLibrarySequence = createMutationHook("startLibrarySequence");

/** Start connecting a Google mailbox: `POST /v1/mailboxes/oauth/start`, needs `mailboxes.connect`. */
export const useStartMailboxOAuth = createMutationHook("startMailboxOAuth");

/** Test whether a mailbox's email reaches the inbox: `POST /v1/mailboxes/{id}/placement-tests`, needs `mailboxes.connect`. */
export const useStartPlacementTest = createMutationHook("startPlacementTest");

/** Start a reply draft in a thread that has none; it waits for approval: `POST /v1/threads/{id}/draft`, needs `drafts.approve`. */
export const useStartThreadDraft = createMutationHook("startThreadDraft");

/** Stop a group being read; what was approved stays approved: `POST /v1/email-groups/{id}/stop`, needs `drafts.approve`. */
export const useStopEmailGroup = createMutationHook("stopEmailGroup");

/** Stop an enrolment: no further step is sent: `POST /v1/enrollments/{id}/stop`, needs `campaigns.launch`. */
export const useStopEnrollment = createMutationHook("stopEnrollment");

/** Stop researching the persona's companies; runs already going finish: `POST /v1/personas/{id}/research/stop`, needs `offers.update`. */
export const useStopPersonaResearch = createMutationHook("stopPersonaResearch");

/** Never email one address again, in every workspace; this cannot be undone: `POST /v1/campaigns/do-not-contact/addresses`, needs `campaigns.launch`. */
export const useSuppressPerson = createMutationHook("suppressPerson");

/** Read a mailbox for new mail now: `POST /v1/mailboxes/{id}/sync`, needs `mailboxes.connect`. */
export const useSyncMailbox = createMutationHook("syncMailbox");

/** Turn automatic approval off and take back what has not been sent: `POST /v1/auto-approval/take-back`, needs `settings.update`. */
export const useTakeBackAutoApprovals = createMutationHook("takeBackAutoApprovals");

/** Take the next task, with everything needed to do it: `POST /v1/tasks/next`, needs `offers.update`. */
export const useTakeNextTask = createMutationHook("takeNextTask");

/** Send a signed `webhook.test` delivery to the endpoint now: `POST /v1/webhook-endpoints/{id}/test`, needs `settings.update`. */
export const useTestWebhookEndpoint = createMutationHook("testWebhookEndpoint");

/** Give a departed member's items to another member: `POST /v1/ownership/transfers`, needs `ownership.manage`, and a recent sign-in. */
export const useTransferItems = createMutationHook("transferItems");

/** Try words and addresses on the newest researched companies, with what matched: `POST /v1/site-signals/try`, needs `offers.update`. */
export const useTrySiteSignal = createMutationHook("trySiteSignal");

/** Undo a draft's approval while its undo window is open: `POST /v1/drafts/{id}/undo`, needs `drafts.approve`. */
export const useUndoDraftApproval = createMutationHook("undoDraftApproval");

/** Take back the approvals of a group whose emails are not sent yet: `POST /v1/email-groups/{id}/undo`, needs `drafts.approve`. */
export const useUndoEmailGroup = createMutationHook("undoEmailGroup");

/** Archive the companies an import added: `POST /v1/imports/{id}/undo`, needs `campaigns.launch`. */
export const useUndoImport = createMutationHook("undoImport");

/** Undo your own rejection of a contact's angle, within 30 seconds: `POST /v1/review/{contactId}/reject/undo`, needs `drafts.approve`. */
export const useUndoRejection = createMutationHook("undoRejection");

/** Take a win back, or stop looking for it: `POST /v1/wins/{winId}/undo`, needs `threads.label`. */
export const useUndoWin = createMutationHook("undoWin");

/** Correct a commitment: its kind, text, person or date: `PATCH /v1/companies/{id}/account/commitments/{commitmentId}`, needs `threads.label`. */
export const useUpdateAccountCommitment = createMutationHook("updateAccountCommitment");

/** Save a new version of a note; earlier versions are kept: `PATCH /v1/companies/{id}/account/notes/{noteId}`, needs `threads.label`. */
export const useUpdateAccountNote = createMutationHook("updateAccountNote");

/** Change an attribute's key, title, meaning or choices: `PATCH /v1/attributes/{attributeId}`, needs `settings.update`. */
export const useUpdateAttribute = createMutationHook("updateAttribute");

/** Change a campaign: name, offer, persona version, pool, A/B subjects or footer: `PUT /v1/campaigns/{id}`, needs `campaigns.launch`. */
export const useUpdateCampaign = createMutationHook("updateCampaign");

/** Change a contact's name, title, address or time zone: `PATCH /v1/contacts/{id}`, needs `campaigns.launch`. */
export const useUpdateContact = createMutationHook("updateContact");

/** Edit, disable or enable an instance provider app: `PATCH /v1/provider-apps/instance/{id}`, needs `instance_settings.update`, and a recent sign-in. */
export const useUpdateInstanceProviderApp = createMutationHook("updateInstanceProviderApp");

/** Change a settings section's instance value: `PUT /v1/settings/{section}/instance`, needs `instance_settings.update`. */
export const useUpdateInstanceSetting = createMutationHook("updateInstanceSetting");

/** Edit, disable or enable one of this workspace's provider apps: `PATCH /v1/provider-apps/{id}`, needs `settings.update`, and a recent sign-in. */
export const useUpdateProviderApp = createMutationHook("updateProviderApp");

/** Name the DKIM selector to check, then check again: `PATCH /v1/domains/{id}`, needs `settings.update`. */
export const useUpdateSendingDomain = createMutationHook("updateSendingDomain");

/** Change a settings section for this workspace: `PUT /v1/settings/{section}`, needs `settings.update`. */
export const useUpdateSetting = createMutationHook("updateSetting");

/** Change a site signal's name, what it looks for, or whether first emails may cite it: `PATCH /v1/site-signals/{signalId}`, needs `offers.update`. */
export const useUpdateSiteSignal = createMutationHook("updateSiteSignal");

/** Change where the tracking domain's root path redirects: `PATCH /v1/tracking-domains/{id}`, needs `settings.update`. */
export const useUpdateTrackingDomain = createMutationHook("updateTrackingDomain");

/** Change a webhook endpoint, or turn it off or on: `PATCH /v1/webhook-endpoints/{id}`, needs `settings.update`. */
export const useUpdateWebhookEndpoint = createMutationHook("updateWebhookEndpoint");

/** Check the setup code and read where setup stands: `POST /v1/setup/verify`, public. */
export const useVerifySetup = createMutationHook("verifySetup");

/** Finish a hosted sign-in: `POST /v1/auth/verify`, public. */
export const useVerifySignIn = createMutationHook("verifySignIn");

/** Write first emails for people added after their company's research: `POST /v1/personas/{id}/new-people/first-emails`, needs `offers.update`. */
export const useWriteFirstEmails = createMutationHook("writeFirstEmails");

/** Write a domain's missing SPF and DMARC records through Cloudflare: `POST /v1/domains/{id}/records`, needs `settings.update`. */
export const useWriteSendingDomainRecords = createMutationHook("writeSendingDomainRecords");
