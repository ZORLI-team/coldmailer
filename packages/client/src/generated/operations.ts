// Generated from apps/api/openapi.json by `pnpm --filter @ce/client generate`. Do not edit.
import type * as Schemas from "./schemas.ts";

/** How the client sends an operation. */
export interface OperationSpec {
  readonly method: "GET" | "PUT" | "POST" | "PATCH" | "DELETE";
  /** The path with `{name}` placeholders for its path parameters. */
  readonly path: string;
  readonly pathParams: readonly string[];
  readonly queryParams: readonly string[];
  /** Headers the caller may set from `input.headers`. */
  readonly headerParams: readonly string[];
  /** Whether a JSON body is sent. */
  readonly body: boolean;
  readonly successStatus: number;
  /** `public` or the permission key the API checks. */
  readonly permission: string;
  readonly recentSignIn: boolean;
}

/** Every operation of the API: what it takes, what it answers and its error statuses. */
export interface Operations {
  /** Record what was told to the company: a price, discount, term, promise or next step: `POST /v1/companies/{id}/account/commitments`, needs `threads.label`. */
  addAccountCommitment: {
    input: {
      path: {
        id: string;
      };
      body: Schemas.AccountCommitmentInput;
    };
    inputRequired: true;
    output: Schemas.AccountCommitment;
    errorStatus: 400 | 401 | 403 | 404 | 422;
  };
  /** Add a note to the company's account; reply drafts read the newest notes: `POST /v1/companies/{id}/account/notes`, needs `threads.label`. */
  addAccountNote: {
    input: {
      path: {
        id: string;
      };
      body: Schemas.AccountNoteInput;
    };
    inputRequired: true;
    output: Schemas.AccountNote;
    errorStatus: 400 | 401 | 403 | 404;
  };
  /** Record who introduced someone at the company, or whom they report to: `POST /v1/companies/{id}/account/relationships`, needs `threads.label`. */
  addAccountRelationship: {
    input: {
      path: {
        id: string;
      };
      body: Schemas.AccountRelationshipInput;
    };
    inputRequired: true;
    output: Schemas.AccountRelationship;
    errorStatus: 401 | 403 | 404 | 409 | 422;
  };
  /** Save an approved answer to an offer; reply drafts may cite it from now on: `POST /v1/offers/{id}/answers`, needs `offers.update`. */
  addApprovedAnswer: {
    input: {
      path: {
        id: string;
      };
      body: Schemas.ApprovedAnswerInput;
    };
    inputRequired: true;
    output: Schemas.ApprovedAnswer;
    errorStatus: 400 | 401 | 403 | 404 | 409;
  };
  /** Connect Cal.com or Calendly, so booked meetings are marked by themselves: `POST /v1/booking-connections`, needs `settings.update`, and a recent sign-in. */
  addBookingConnection: {
    input: {
      body: Schemas.NewBookingConnection;
    };
    inputRequired: true;
    output: Schemas.NewBookingConnectionAnswer;
    errorStatus: 400 | 401 | 403 | 409 | 422 | 503;
  };
  /** Add a provider app every workspace may use: `POST /v1/provider-apps/instance`, needs `instance_settings.update`, and a recent sign-in. */
  addInstanceProviderApp: {
    input: {
      body: Schemas.NewProviderApp;
    };
    inputRequired: true;
    output: Schemas.ProviderAppAnswer;
    errorStatus: 400 | 401 | 403 | 409 | 422 | 503;
  };
  /** Add a provider app to this workspace: `POST /v1/provider-apps`, needs `settings.update`, and a recent sign-in. */
  addProviderApp: {
    input: {
      body: Schemas.NewProviderApp;
    };
    inputRequired: true;
    output: Schemas.ProviderAppAnswer;
    errorStatus: 400 | 401 | 403 | 409 | 422 | 503;
  };
  /** Add a sending domain and check its DNS records: `POST /v1/domains`, needs `settings.update`. */
  addSendingDomain: {
    input: {
      body: Schemas.NewSendingDomain;
    };
    inputRequired: true;
    output: Schemas.SendingDomainAnswer;
    errorStatus: 400 | 401 | 403 | 409 | 422;
  };
  /** Add a tracking domain as a custom hostname: `POST /v1/tracking-domains`, needs `settings.update`. */
  addTrackingDomain: {
    input: {
      body: Schemas.NewTrackingDomain;
    };
    inputRequired: true;
    output: Schemas.TrackingDomainAnswer;
    errorStatus: 400 | 401 | 403 | 409 | 422 | 502;
  };
  /** Add a webhook endpoint: `POST /v1/webhook-endpoints`, needs `settings.update`, and a recent sign-in. */
  addWebhookEndpoint: {
    input: {
      body: Schemas.NewWebhookEndpoint;
    };
    inputRequired: true;
    output: Schemas.NewWebhookEndpointAnswer;
    errorStatus: 400 | 401 | 403 | 422;
  };
  /** Save the persona's next version with one proposed change: `POST /v1/personas/{id}/proposals/apply`, needs `offers.update`. */
  applyPersonaProposal: {
    input: {
      path: {
        id: string;
      };
      body: Schemas.PersonaProposalKey;
    };
    inputRequired: true;
    output: Schemas.PersonaProposalApplied;
    errorStatus: 400 | 401 | 403 | 404 | 409;
  };
  /** Approve a contact's angle, edited or not, and enrol them in its persona's campaign: `POST /v1/review/{contactId}/approve`, needs `drafts.approve`. */
  approveAngle: {
    input: {
      path: {
        contactId: string;
      };
      body: Schemas.ApproveAngleInput;
    };
    inputRequired: true;
    output: Schemas.ReviewDecision;
    errorStatus: 400 | 401 | 403 | 404 | 409 | 422 | 503;
  };
  /** Approve a draft; it is sent in its thread when the undo window closes: `POST /v1/drafts/{id}/approve`, needs `drafts.approve`. */
  approveDraft: {
    input: {
      path: {
        id: string;
      };
      body: Schemas.DraftVersionPick;
    };
    inputRequired: true;
    output: Schemas.DraftAnswer;
    errorStatus: 400 | 401 | 403 | 404 | 409;
  };
  /** Approve the rest of a group, once every email of its sample is approved: `POST /v1/email-groups/{id}/approve`, needs `drafts.approve`. */
  approveEmailGroup: {
    input: {
      path: {
        id: string;
      };
      body: Schemas.ApproveRestInput;
    };
    inputRequired: true;
    output: Schemas.EmailGroup;
    errorStatus: 400 | 401 | 403 | 404 | 409;
  };
  /** Archive an attribute: its values are kept, and drafts and first emails stop reading them: `POST /v1/attributes/{attributeId}/archive`, needs `settings.update`. */
  archiveAttribute: {
    input: {
      path: {
        /** The attribute's id, from the list. */
        attributeId: string;
      };
    };
    inputRequired: true;
    output: Schemas.Attribute;
    errorStatus: 401 | 403 | 404;
  };
  /** Archive a campaign: its enrolments stop, its companies are released, its results stay: `POST /v1/campaigns/{id}/archive`, needs `campaigns.launch`. */
  archiveCampaign: {
    input: {
      path: {
        id: string;
      };
    };
    inputRequired: true;
    output: Schemas.Campaign;
    errorStatus: 401 | 403 | 404 | 409;
  };
  /** Archive the company: hidden from lists (`?archived=true` shows it), kept whole; refused while in use: `POST /v1/companies/{id}/archive`, needs `campaigns.launch`. */
  archiveCompany: {
    input: {
      path: {
        id: string;
      };
    };
    inputRequired: true;
    output: Schemas.ArchiveState;
    errorStatus: 401 | 403 | 404 | 409;
  };
  /** Archive a goal: no new offer takes it, and offers that name it keep it: `POST /v1/goals/{goal}/archive`, needs `offers.update`. */
  archiveGoal: {
    input: {
      path: {
        /** The goal's key; a new one makes a new goal. */
        goal: string;
      };
    };
    inputRequired: true;
    output: Schemas.Goal;
    errorStatus: 401 | 403 | 404;
  };
  /** Archive the offer: hidden from lists (`?archived=true` shows it), kept whole; refused while in use: `POST /v1/offers/{id}/archive`, needs `offers.update`. */
  archiveOffer: {
    input: {
      path: {
        id: string;
      };
    };
    inputRequired: true;
    output: Schemas.ArchiveState;
    errorStatus: 401 | 403 | 404 | 409;
  };
  /** Archive the persona: hidden from lists (`?archived=true` shows it), kept whole; refused while in use: `POST /v1/personas/{id}/archive`, needs `offers.update`. */
  archivePersona: {
    input: {
      path: {
        id: string;
      };
    };
    inputRequired: true;
    output: Schemas.ArchiveState;
    errorStatus: 401 | 403 | 404 | 409;
  };
  /** Archive the sequence: hidden from lists (`?archived=true` shows it), kept whole; refused while in use: `POST /v1/sequences/{id}/archive`, needs `campaigns.launch`. */
  archiveSequence: {
    input: {
      path: {
        id: string;
      };
    };
    inputRequired: true;
    output: Schemas.ArchiveState;
    errorStatus: 401 | 403 | 404 | 409;
  };
  /** Remove a site signal: research stops looking for it; what it saw is kept: `POST /v1/site-signals/{signalId}/archive`, needs `offers.update`. */
  archiveSiteSignal: {
    input: {
      path: {
        /** The id of a site signal the workspace defined, from the list. */
        signalId: string;
      };
    };
    inputRequired: true;
    output: Schemas.OwnSiteSignal;
    errorStatus: 401 | 403 | 404 | 409;
  };
  /** Set who works a shared mailbox's thread: `PUT /v1/threads/{id}/assignee`, needs `mailboxes.send_shared`. */
  assignThread: {
    input: {
      path: {
        id: string;
      };
      body: Schemas.ThreadAssigneeInput;
    };
    inputRequired: true;
    output: Schemas.ThreadAssignee;
    errorStatus: 400 | 401 | 403 | 404 | 422;
  };
  /** Provision BuildBase workspaces no webhook provisioned: `POST /v1/provisioning/backfill`, needs `instance_settings.update`, and a recent sign-in. */
  backfillProvisioning: {
    input: Record<string, never>;
    inputRequired: false;
    output: Schemas.ProvisioningBackfill;
    errorStatus: 401 | 403 | 503;
  };
  /** Share or un-share a resource you own: `PUT /v1/resources/{type}/{id}/scope`, needs `resources.share`. */
  changeResourceScope: {
    input: {
      path: {
        type: "mailbox" | "persona" | "offer" | "provider_app";
        id: string;
      };
      body: {
        /** Personal: you only. Shared: every member. */
        scope: "personal" | "shared";
      };
    };
    inputRequired: true;
    output: {
      resource: Schemas.OwnedResource;
    };
    errorStatus: 400 | 401 | 403 | 404 | 409 | 422;
  };
  /** Change a rule, switch it on or off, or remove it: `PATCH /v1/task-rules/{ruleId}`, needs `offers.update`. */
  changeTaskRule: {
    input: {
      path: {
        ruleId: string;
      };
      body: Schemas.ChangeTaskRule;
    };
    inputRequired: true;
    output: Schemas.TaskRule;
    errorStatus: 400 | 401 | 403 | 404 | 409 | 422;
  };
  /** Change a task type, or switch it on or off: `PATCH /v1/task-types/{typeId}`, needs `offers.update`. */
  changeTaskType: {
    input: {
      path: {
        typeId: string;
      };
      body: Schemas.ChangeTaskType;
    };
    inputRequired: true;
    output: Schemas.TaskType;
    errorStatus: 400 | 401 | 403 | 404 | 409;
  };
  /** Check a sending domain's MX, SPF, DKIM and DMARC records now: `POST /v1/domains/{id}/check`, needs `settings.update`. */
  checkSendingDomain: {
    input: {
      path: {
        id: string;
      };
    };
    inputRequired: true;
    output: Schemas.SendingDomainAnswer;
    errorStatus: 401 | 403 | 404;
  };
  /** Check the stored pages of companies not checked for a site signal yet: `POST /v1/site-signals/{signalId}/check`, needs `offers.update`. */
  checkSiteSignal: {
    input: {
      path: {
        /** The id of a site signal the workspace defined, from the list. */
        signalId: string;
      };
      body: Schemas.OwnSiteSignalCheckInput;
    };
    inputRequired: true;
    output: Schemas.OwnSiteSignalCheck;
    errorStatus: 400 | 401 | 403 | 404;
  };
  /** Check the tracking domain's CNAME and certificate now: `POST /v1/tracking-domains/{id}/check`, needs `settings.update`. */
  checkTrackingDomain: {
    input: {
      path: {
        id: string;
      };
    };
    inputRequired: true;
    output: Schemas.TrackingDomainAnswer;
    errorStatus: 401 | 403 | 404 | 409 | 422 | 502;
  };
  /** Clear one attribute of a company, contact or member: `DELETE /v1/attributes/values/{target}/{entityId}/{attributeId}`, needs `threads.label`. */
  clearAttributeValue: {
    input: {
      path: {
        /** What the attribute describes: a `company`, a `contact` (a person at a company) or a `member` (a person in this workspace, who sends). */
        target: "company" | "contact" | "member";
        /** The company (`co_…`), the contact (`ct_…`), or the member's user id; `me` for your own member attributes. */
        entityId: string;
        /** The attribute's id, from the list. */
        attributeId: string;
      };
    };
    inputRequired: true;
    output: Schemas.AttributeValue;
    errorStatus: 401 | 403 | 404 | 422;
  };
  /** Keep a suggested commitment: it becomes a commitment reply drafts stay consistent with: `POST /v1/companies/{id}/account/suggestions/{suggestionId}/confirm`, needs `threads.label`. */
  confirmAccountSuggestion: {
    input: {
      path: {
        id: string;
        suggestionId: string;
      };
      body?: Schemas.AccountSuggestionKeep;
    };
    inputRequired: true;
    output: Schemas.AccountSuggestionKept;
    errorStatus: 400 | 401 | 403 | 404 | 409;
  };
  /** Connect a mailbox with SMTP and IMAP: `POST /v1/mailboxes/smtp`, needs `mailboxes.connect`, and a recent sign-in. */
  connectSmtpMailbox: {
    input: {
      body: Schemas.SmtpMailbox;
    };
    inputRequired: true;
    output: Schemas.ConnectedMailbox;
    errorStatus: 400 | 401 | 403 | 409 | 422 | 503;
  };
  /** How many of the campaign's contacts are where, and which sends are stuck: `GET /v1/campaigns/{id}/enrollments/counts`, needs `resources.read`. */
  countCampaignEnrollments: {
    input: {
      path: {
        id: string;
      };
    };
    inputRequired: true;
    output: Schemas.CampaignContactCounts;
    errorStatus: 401 | 403 | 404;
  };
  /** How many people and companies are at each stage: `GET /v1/places/counts`, needs `resources.read`. */
  countPlaces: {
    input: Record<string, never>;
    inputRequired: false;
    output: Schemas.PlaceCounts;
    errorStatus: 401 | 403;
  };
  /** Count the tasks in each group: `GET /v1/tasks/summary`, needs `resources.read`. */
  countTasks: {
    input: Record<string, never>;
    inputRequired: false;
    output: Schemas.TaskSummary;
    errorStatus: 401 | 403;
  };
  /** Count the threads of each inbox filter: `GET /v1/threads/counts`, needs `threads.read_shared`. */
  countThreads: {
    input: {
      query?: {
        /** My inbox (your mailboxes), Team (shared mailboxes) or All (everything you may see). */
        view?: "mine" | "team" | "all";
        /** Only this mailbox. */
        mailboxId?: string;
      };
    };
    inputRequired: false;
    output: Schemas.InboxCounts;
    errorStatus: 400 | 401 | 403;
  };
  /** Make an API key for one role of the workspace: `POST /v1/api-keys`, needs `settings.update`, and a recent sign-in. */
  createApiKey: {
    input: {
      body: Schemas.NewApiKey;
    };
    inputRequired: true;
    output: Schemas.NewApiKeyAnswer;
    errorStatus: 400 | 401 | 403 | 422;
  };
  /** Define an attribute: its key, title, what it means, target and type: `POST /v1/attributes`, needs `settings.update`. */
  createAttribute: {
    input: {
      body: Schemas.AttributeInput;
    };
    inputRequired: true;
    output: Schemas.Attribute;
    errorStatus: 400 | 401 | 403 | 409 | 422;
  };
  /** Create a draft campaign: offer, persona version, sequence, mailbox pool: `POST /v1/campaigns`, needs `campaigns.launch`. */
  createCampaign: {
    input: {
      headers?: {
        /** Optional. A key you choose (at most 255 characters) so a retried create is not made twice: the same key and body within 86400 seconds answer the first answer again, with `Idempotent-Replayed: true`. */
        "Idempotency-Key"?: string;
      };
      body: Schemas.CampaignInput;
    };
    inputRequired: true;
    output: Schemas.Campaign;
    errorStatus: 400 | 401 | 403 | 404 | 409;
  };
  /** Create an offer (its version 1), shared with the workspace: `POST /v1/offers`, needs `offers.update`. */
  createOffer: {
    input: {
      headers?: {
        /** Optional. A key you choose (at most 255 characters) so a retried create is not made twice: the same key and body within 86400 seconds answer the first answer again, with `Idempotent-Replayed: true`. */
        "Idempotency-Key"?: string;
      };
      body: Schemas.OfferInput;
    };
    inputRequired: true;
    output: Schemas.Offer;
    errorStatus: 400 | 401 | 403 | 422;
  };
  /** Create a persona (its version 1), personal unless shared: `POST /v1/personas`, needs `offers.update`. */
  createPersona: {
    input: {
      headers?: {
        /** Optional. A key you choose (at most 255 characters) so a retried create is not made twice: the same key and body within 86400 seconds answer the first answer again, with `Idempotent-Replayed: true`. */
        "Idempotency-Key"?: string;
      };
      body: Schemas.NewPersonaInput;
    };
    inputRequired: true;
    output: Schemas.Persona;
    errorStatus: 400 | 401 | 403 | 422;
  };
  /** Create a sequence (its version 1): `POST /v1/sequences`, needs `campaigns.launch`. */
  createSequence: {
    input: {
      headers?: {
        /** Optional. A key you choose (at most 255 characters) so a retried create is not made twice: the same key and body within 86400 seconds answer the first answer again, with `Idempotent-Replayed: true`. */
        "Idempotency-Key"?: string;
      };
      body: Schemas.SequenceInput;
    };
    inputRequired: true;
    output: Schemas.Sequence;
    errorStatus: 400 | 401 | 403;
  };
  /** Define a site signal: its name and the words or addresses to look for: `POST /v1/site-signals`, needs `offers.update`. */
  createSiteSignal: {
    input: {
      headers?: {
        /** Optional. A key you choose (at most 255 characters) so a retried create is not made twice: the same key and body within 86400 seconds answer the first answer again, with `Idempotent-Replayed: true`. */
        "Idempotency-Key"?: string;
      };
      body: Schemas.OwnSiteSignalInput;
    };
    inputRequired: true;
    output: Schemas.OwnSiteSignal;
    errorStatus: 400 | 401 | 403 | 409 | 422;
  };
  /** Add a task for the agents: `POST /v1/tasks`, needs `offers.update`. */
  createTask: {
    input: {
      headers?: {
        /** Optional. A key you choose (at most 255 characters) so a retried create is not made twice: the same key and body within 86400 seconds answer the first answer again, with `Idempotent-Replayed: true`. */
        "Idempotency-Key"?: string;
      };
      body: Schemas.CreateTask;
    };
    inputRequired: true;
    output: Schemas.CreatedTask;
    errorStatus: 400 | 401 | 403 | 404 | 409 | 422;
  };
  /** Add a rule: when something happens, only if it fits, add these tasks: `POST /v1/task-rules`, needs `offers.update`. */
  createTaskRule: {
    input: {
      headers?: {
        /** Optional. A key you choose (at most 255 characters) so a retried create is not made twice: the same key and body within 86400 seconds answer the first answer again, with `Idempotent-Replayed: true`. */
        "Idempotency-Key"?: string;
      };
      body: Schemas.CreateTaskRule;
    };
    inputRequired: true;
    output: Schemas.TaskRule;
    errorStatus: 400 | 401 | 403 | 422;
  };
  /** Add a task type: its guide, its fields and its rules: `POST /v1/task-types`, needs `offers.update`. */
  createTaskType: {
    input: {
      headers?: {
        /** Optional. A key you choose (at most 255 characters) so a retried create is not made twice: the same key and body within 86400 seconds answer the first answer again, with `Idempotent-Replayed: true`. */
        "Idempotency-Key"?: string;
      };
      body: Schemas.CreateTaskType;
    };
    inputRequired: true;
    output: Schemas.TaskType;
    errorStatus: 400 | 401 | 403 | 409 | 422;
  };
  /** Decide on a task: approve, ask for changes, reject, try again, take over or cancel: `POST /v1/tasks/{taskId}/decision`, needs `drafts.approve`. */
  decideTask: {
    input: {
      path: {
        taskId: string;
      };
      body: Schemas.TaskDecision;
    };
    inputRequired: true;
    output: Schemas.Task;
    errorStatus: 400 | 401 | 403 | 404 | 409 | 422;
  };
  /** Delete a person everywhere in the workspace, keeping only their suppression hash: `POST /v1/people/delete`, needs `data.export`, and a recent sign-in. */
  deletePerson: {
    input: {
      body: Schemas.DeletePerson;
    };
    inputRequired: true;
    output: Schemas.DeletedPerson;
    errorStatus: 400 | 401 | 403 | 404;
  };
  /** Discard a draft; nothing is sent: `POST /v1/drafts/{id}/discard`, needs `drafts.approve`. */
  discardDraft: {
    input: {
      path: {
        id: string;
      };
      body: Schemas.DraftVersionPick;
    };
    inputRequired: true;
    output: Schemas.DraftAnswer;
    errorStatus: 400 | 401 | 403 | 404 | 409;
  };
  /** Dismiss a suggested commitment: it is never used, nor suggested again: `POST /v1/companies/{id}/account/suggestions/{suggestionId}/dismiss`, needs `threads.label`. */
  dismissAccountSuggestion: {
    input: {
      path: {
        id: string;
        suggestionId: string;
      };
    };
    inputRequired: true;
    output: Schemas.AccountCommitmentSuggestion;
    errorStatus: 401 | 403 | 404 | 409;
  };
  /** Dismiss a dead letter: its event is not sent again: `DELETE /v1/dead-letters/{id}`, needs `dead_letters.replay`. */
  dismissDeadLetter: {
    input: {
      path: {
        /** `<event id>:<handler>`, as listed. */
        id: string;
      };
    };
    inputRequired: true;
    output: undefined;
    errorStatus: 400 | 401 | 403 | 404;
  };
  /** Dismiss a proposed persona change; it is not proposed again: `POST /v1/personas/{id}/proposals/dismiss`, needs `offers.update`. */
  dismissPersonaProposal: {
    input: {
      path: {
        id: string;
      };
      body: Schemas.PersonaProposalKey;
    };
    inputRequired: true;
    output: Schemas.Calibration;
    errorStatus: 400 | 401 | 403 | 404;
  };
  /** Download a zip of a ready export (JSON Lines files per table; manifest.json in the last one): `GET /v1/exports/{id}/file`, needs `data.export`, and a recent sign-in. */
  downloadExport: {
    input: {
      path: {
        id: string;
      };
      query?: {
        /** Which zip, from 1 to the export's `files`. */
        file?: number;
      };
    };
    inputRequired: true;
    output: undefined;
    errorStatus: 401 | 403 | 404 | 409;
  };
  /** Replace a draft's text with your own; it is ready for approval: `PUT /v1/drafts/{id}/body`, needs `drafts.approve`. */
  editDraft: {
    input: {
      path: {
        id: string;
      };
      body: Schemas.DraftEdit;
    };
    inputRequired: true;
    output: Schemas.DraftAnswer;
    errorStatus: 400 | 401 | 403 | 404 | 409;
  };
  /** Improve a first email that waits for approval: `PUT /v1/review/{contactId}/email`, needs `drafts.approve`. */
  editFirstEmail: {
    input: {
      path: {
        contactId: string;
      };
      body: Schemas.EditFirstEmailInput;
    };
    inputRequired: true;
    output: Schemas.ReviewItem;
    errorStatus: 400 | 401 | 403 | 404 | 409 | 422;
  };
  /** Change what an unfinished task says, its priority or its due time: `PATCH /v1/tasks/{taskId}`, needs `offers.update`. */
  editTask: {
    input: {
      path: {
        taskId: string;
      };
      body: Schemas.EditTask;
    };
    inputRequired: true;
    output: Schemas.Task;
    errorStatus: 400 | 401 | 403 | 404 | 409;
  };
  /** Enrol a contact by email address; its first step waits for the send window: `POST /v1/sequences/{id}/enrollments`, needs `campaigns.launch`. */
  enrolContact: {
    input: {
      path: {
        id: string;
      };
      headers?: {
        /** Optional. A key you choose (at most 255 characters) so a retried create is not made twice: the same key and body within 86400 seconds answer the first answer again, with `Idempotent-Replayed: true`. */
        "Idempotency-Key"?: string;
      };
      body: Schemas.EnrolmentInput;
    };
    inputRequired: true;
    output: Schemas.Enrolment;
    errorStatus: 400 | 401 | 403 | 404 | 409 | 422 | 503;
  };
  /** How long the first emails of a batch would take: `GET /v1/send-queue/estimate`, needs `resources.read`. */
  estimateSending: {
    input: {
      query: {
        campaignId: string;
        /** How many people would be approved into the campaign now. */
        count: number;
        /** The time zone to reckon their send window in. */
        timeZone: string;
      };
    };
    inputRequired: true;
    output: Schemas.SendEstimate;
    errorStatus: 400 | 401 | 403 | 404;
  };
  /** Finish a task yourself with your own result: `POST /v1/tasks/{taskId}/finish`, needs `drafts.approve`. */
  finishTask: {
    input: {
      path: {
        taskId: string;
      };
      body: Schemas.FinishTask;
    };
    inputRequired: true;
    output: Schemas.Task;
    errorStatus: 400 | 401 | 403 | 404 | 409 | 422;
  };
  /** Forget the Cloudflare API token: `DELETE /v1/domains/cloudflare-token`, needs `settings.update`, and a recent sign-in. */
  forgetCloudflareToken: {
    input: Record<string, never>;
    inputRequired: false;
    output: Schemas.CloudflareConnection;
    errorStatus: 401 | 403;
  };
  /** Disconnect Cloudflare for SaaS: forget the token and the zone: `DELETE /v1/tracking-domains/setup`, needs `instance_settings.update`, and a recent sign-in. */
  forgetTrackingDomainsSetup: {
    input: Record<string, never>;
    inputRequired: false;
    output: Schemas.TrackingDomainsSetup;
    errorStatus: 401 | 403;
  };
  /** What we have told a company: commitments, notes, people, conversations and attributes: `GET /v1/companies/{id}/account`, needs `resources.read`. */
  getAccount: {
    input: {
      path: {
        id: string;
      };
    };
    inputRequired: true;
    output: Schemas.Account;
    errorStatus: 401 | 403 | 404;
  };
  /** The MCP URL and whether agents can sign in to it: `GET /v1/mcp/connection`, needs `resources.read`. */
  getAgentConnection: {
    input: Record<string, never>;
    inputRequired: false;
    output: Schemas.AgentConnection;
    errorStatus: 401 | 403;
  };
  /** Read a company's, contact's or member's attributes, set or not: `GET /v1/attributes/values/{target}/{entityId}`, needs `resources.read`. */
  getAttributeValues: {
    input: {
      path: {
        /** What the attribute describes: a `company`, a `contact` (a person at a company) or a `member` (a person in this workspace, who sends). */
        target: "company" | "contact" | "member";
        /** The company (`co_…`), the contact (`ct_…`), or the member's user id; `me` for your own member attributes. */
        entityId: string;
      };
    };
    inputRequired: true;
    output: Schemas.AttributeValues;
    errorStatus: 401 | 403 | 404;
  };
  /** The checklist by which first emails are approved automatically: `GET /v1/auto-approval`, needs `resources.read`. */
  getAutoApproval: {
    input: Record<string, never>;
    inputRequired: false;
    output: Schemas.AutoApproval;
    errorStatus: 401 | 403;
  };
  /** A persona's calibration sample with marks, and its proposed changes: `GET /v1/personas/{id}/calibration`, needs `resources.read`. */
  getCalibration: {
    input: {
      path: {
        id: string;
      };
    };
    inputRequired: true;
    output: Schemas.Calibration;
    errorStatus: 401 | 403 | 404;
  };
  /** A campaign with its pool, A/B subjects, footer and launch checks: `GET /v1/campaigns/{id}`, needs `resources.read`. */
  getCampaign: {
    input: {
      path: {
        id: string;
      };
    };
    inputRequired: true;
    output: Schemas.Campaign;
    errorStatus: 401 | 403 | 404;
  };
  /** One company and the people known there: `GET /v1/companies/{id}`, needs `resources.read`. */
  getCompany: {
    input: {
      path: {
        id: string;
      };
    };
    inputRequired: true;
    output: Schemas.Company;
    errorStatus: 401 | 403 | 404;
  };
  /** The built-in company list: whether there is one, and its countries: `GET /v1/company-directory`, needs `resources.read`. */
  getCompanyDirectory: {
    input: Record<string, never>;
    inputRequired: false;
    output: Schemas.CompanyDirectory;
    errorStatus: 401 | 403;
  };
  /** A country's kinds of business and regions in the company list: `GET /v1/company-directory/{country}`, needs `resources.read`. */
  getCompanyDirectoryCountry: {
    input: {
      path: {
        /** The country's two-letter code. */
        country: string;
      };
      query?: {
        /** Only kinds of business these words fit, best first, such as `dentist`. */
        q?: string;
      };
    };
    inputRequired: true;
    output: Schemas.CompanyDirectoryCountry;
    errorStatus: 401 | 403 | 404;
  };
  /** Where one company stands for a persona (by default, the one last scored): `GET /v1/fit/{companyId}`, needs `resources.read`. */
  getCompanyFit: {
    input: {
      path: {
        companyId: string;
      };
      query?: {
        /** The persona whose fit is meant; the one last scored (or, to move back, last rejected) when left out. */
        personaId?: string;
      };
    };
    inputRequired: true;
    output: Schemas.FitScore;
    errorStatus: 401 | 403 | 404;
  };
  /** Who said what to whom at a company, newest first: `GET /v1/companies/{id}/timeline`, needs `resources.read`. */
  getCompanyTimeline: {
    input: {
      path: {
        id: string;
      };
      query?: {
        /** The `nextCursor` of the previous page. Keep the other fields as they were. */
        cursor?: string;
        /** Rows on the page. */
        limit?: number;
      };
    };
    inputRequired: true;
    output: Schemas.AccountTimeline;
    errorStatus: 400 | 401 | 403 | 404;
  };
  /** Runtime config for the app: `GET /config.json`, public. */
  getConfig: {
    input: Record<string, never>;
    inputRequired: false;
    output: Schemas.PublicConfig;
    errorStatus: 503;
  };
  /** Read every setup section of this instance: `GET /v1/deployment`, needs `instance_settings.read`. */
  getDeployment: {
    input: Record<string, never>;
    inputRequired: false;
    output: Schemas.Deployment;
    errorStatus: 401 | 403;
  };
  /** Read a reply draft: `GET /v1/drafts/{id}`, needs `threads.read_shared`. */
  getDraft: {
    input: {
      path: {
        id: string;
      };
    };
    inputRequired: true;
    output: Schemas.DraftAnswer;
    errorStatus: 400 | 401 | 403 | 404;
  };
  /** A group of first emails: its sample, and what is left to do: `GET /v1/email-groups/{id}`, needs `resources.read`. */
  getEmailGroup: {
    input: {
      path: {
        id: string;
      };
    };
    inputRequired: true;
    output: Schemas.EmailGroup;
    errorStatus: 400 | 401 | 403 | 404;
  };
  /** One event, its handlers and its follow-ups: `GET /v1/events/{id}`, needs `events.read`. */
  getEvent: {
    input: {
      path: {
        id: string;
      };
    };
    inputRequired: true;
    output: Schemas.EventDetail;
    errorStatus: 400 | 401 | 403 | 404;
  };
  /** The events in one file of older events: `GET /v1/events/archives/{id}`, needs `events.read`. */
  getEventArchive: {
    input: {
      path: {
        id: string;
      };
      query?: {
        /** The `nextCursor` of the previous page. Keep the other fields as they were. */
        cursor?: string;
        /** Rows on the page. */
        limit?: number;
        type?: string;
        /** Only events about this id. */
        subject?: string;
        /** Only this chain of events. */
        correlationId?: string;
      };
    };
    inputRequired: true;
    output: Schemas.ArchivedEventPage;
    errorStatus: 400 | 401 | 403 | 404;
  };
  /** Where an export stands: `GET /v1/exports/{id}`, needs `data.export`. */
  getExport: {
    input: {
      path: {
        id: string;
      };
    };
    inputRequired: true;
    output: Schemas.DataExport;
    errorStatus: 401 | 403 | 404;
  };
  /** Liveness check, with setup and vault status: `GET /health`, public. */
  getHealth: {
    input: Record<string, never>;
    inputRequired: false;
    output: Schemas.Health;
    errorStatus: never;
  };
  /** One import and the rows it skipped: `GET /v1/imports/{id}`, needs `resources.read`. */
  getImport: {
    input: {
      path: {
        id: string;
      };
    };
    inputRequired: true;
    output: Schemas.Import;
    errorStatus: 401 | 403 | 404;
  };
  /** Read a settings section's instance value: `GET /v1/settings/{section}/instance`, needs `instance_settings.read`. */
  getInstanceSetting: {
    input: {
      path: {
        /** The settings section. A workspace's sections: `agent_work`, `company_details`, `compliance_footer`, `contact_finding`, `private_mailboxes`, `reply_voice`, `send_window`, `sending`, `sending_domains`, `sending_pause`, `tracking`. */
        section: string;
      };
    };
    inputRequired: true;
    output: Schemas.SettingAnswer;
    errorStatus: 400 | 401 | 403 | 404;
  };
  /** What a mailbox may be connected through: `GET /v1/mailboxes/connect-options`, needs `mailboxes.connect`. */
  getMailboxConnectOptions: {
    input: Record<string, never>;
    inputRequired: false;
    output: Schemas.MailboxConnectOptions;
    errorStatus: 401 | 403;
  };
  /** Every mailbox's health and sending today: `GET /v1/mailboxes/health`, needs `resources.read`. */
  getMailboxHealth: {
    input: {
      query?: {
        /** Only these fields of each item, separated by commas or repeated; `id` always comes too. All of them when left out. */
        fields?: (
          | "id"
          | "address"
          | "displayName"
          | "provider"
          | "visibility"
          | "mine"
          | "access"
          | "status"
          | "sending"
          | "reading"
        )[];
      };
    };
    inputRequired: false;
    output: Schemas.MailboxHealthList;
    errorStatus: 401 | 403;
  };
  /** A sent message's opens and clicks, labelled machine or person: `GET /v1/tracking/messages/{messageId}/activity`, needs `resources.read`. */
  getMessageTrackingActivity: {
    input: {
      path: {
        messageId: string;
      };
      query?: {
        /** `people` (the default) lists only opens and clicks labelled A person or Likely a person; `all` adds Machine and those not classified yet. */
        include?: "people" | "all";
      };
    };
    inputRequired: true;
    output: Schemas.TrackingActivity;
    errorStatus: 400 | 401 | 403 | 404;
  };
  /** An offer at its current (or a named) version, with its approved answers: `GET /v1/offers/{id}`, needs `resources.read`. */
  getOffer: {
    input: {
      path: {
        id: string;
      };
      query?: {
        /** A version to read; the current one by default. */
        version?: number;
      };
    };
    inputRequired: true;
    output: Schemas.Offer;
    errorStatus: 401 | 403 | 404;
  };
  /** This API's OpenAPI document: `GET /openapi.json`, public. */
  getOpenApiDocument: {
    input: Record<string, never>;
    inputRequired: false;
    output: Schemas.OpenApiDocument;
    errorStatus: never;
  };
  /** A persona at its current (or a named) version: `GET /v1/personas/{id}`, needs `resources.read`. */
  getPersona: {
    input: {
      path: {
        id: string;
      };
      query?: {
        /** A version to read; the current one by default. */
        version?: number;
      };
    };
    inputRequired: true;
    output: Schemas.Persona;
    errorStatus: 401 | 403 | 404;
  };
  /** How many companies wait for research for the persona, and its latest research request: `GET /v1/personas/{id}/research`, needs `resources.read`. */
  getPersonaResearch: {
    input: {
      path: {
        id: string;
      };
    };
    inputRequired: true;
    output: Schemas.PersonaResearch;
    errorStatus: 401 | 403 | 404;
  };
  /** Names of contacts and companies by id, and the campaign holding each company: `GET /v1/campaigns/directory`, needs `resources.read`. */
  getProspectDirectory: {
    input: {
      query?: {
        /** Contact ids, comma-separated. */
        contactIds?: string;
        /** Company ids, comma-separated. */
        companyIds?: string;
      };
    };
    inputRequired: false;
    output: Schemas.ProspectDirectory;
    errorStatus: 401 | 403;
  };
  /** Reply rates by persona, angle, step, mailbox and writer, and drafts sent unedited: `GET /v1/results`, needs `resources.read`. */
  getResults: {
    input: {
      query?: {
        /** One campaign; every campaign when left out. */
        campaignId?: string;
        /** UTC days counted back from today, today included. */
        days?: number;
      };
    };
    inputRequired: false;
    output: Schemas.Results;
    errorStatus: 400 | 401 | 403;
  };
  /** A contact's angle: the first email, its numbered claims and their sources: `GET /v1/review/{contactId}`, needs `resources.read`. */
  getReviewItem: {
    input: {
      path: {
        contactId: string;
      };
      query?: {
        /** The `runId` of the queue's row, for someone who has an email for each of two personas; left out, the newest that waits for a decision. */
        runId?: string;
        /** Shows the email as this campaign words it; left out, the campaign an approval would use. */
        campaignId?: string;
      };
    };
    inputRequired: true;
    output: Schemas.ReviewItem;
    errorStatus: 401 | 403 | 404;
  };
  /** Everyone in a running sequence, with the emails that left and those to come: `GET /v1/send-queue/schedule`, needs `resources.read`. */
  getSendSchedule: {
    input: Record<string, never>;
    inputRequired: false;
    output: Schemas.SendSchedule;
    errorStatus: 401 | 403;
  };
  /** A sequence with the steps of its current (or a named) version: `GET /v1/sequences/{id}`, needs `resources.read`. */
  getSequence: {
    input: {
      path: {
        id: string;
      };
      query?: {
        /** A version to read; the current one by default. */
        version?: number;
      };
    };
    inputRequired: true;
    output: Schemas.Sequence;
    errorStatus: 401 | 403 | 404;
  };
  /** Read a settings section for this workspace: `GET /v1/settings/{section}`, needs `settings.read`. */
  getSetting: {
    input: {
      path: {
        /** The settings section. A workspace's sections: `agent_work`, `company_details`, `compliance_footer`, `contact_finding`, `private_mailboxes`, `reply_voice`, `send_window`, `sending`, `sending_domains`, `sending_pause`, `tracking`. */
        section: string;
      };
    };
    inputRequired: true;
    output: Schemas.SettingAnswer;
    errorStatus: 400 | 401 | 403 | 404;
  };
  /** Where first-run setup stands, without the setup code: `GET /v1/setup/status`, public. */
  getSetupStatus: {
    input: Record<string, never>;
    inputRequired: false;
    output: Schemas.PublicSetupStatus;
    errorStatus: never;
  };
  /** Read a task: its details, its result so far and its history: `GET /v1/tasks/{taskId}`, needs `resources.read`. */
  getTask: {
    input: {
      path: {
        taskId: string;
      };
    };
    inputRequired: true;
    output: Schemas.TaskDetail;
    errorStatus: 400 | 401 | 403 | 404;
  };
  /** Read a thread: its messages and its triage label: `GET /v1/threads/{id}`, needs `threads.read_shared`. */
  getThread: {
    input: {
      path: {
        id: string;
      };
    };
    inputRequired: true;
    output: Schemas.InboxThreadView;
    errorStatus: 400 | 401 | 403 | 404;
  };
  /** Read a thread's newest reply draft: `GET /v1/drafts`, needs `threads.read_shared`. */
  getThreadDraft: {
    input: {
      query: {
        /** The thread whose newest draft to read. */
        threadId: string;
      };
    };
    inputRequired: true;
    output: Schemas.ThreadDraftAnswer;
    errorStatus: 400 | 401 | 403 | 404;
  };
  /** Read the instance's Cloudflare for SaaS setup for tracking domains: `GET /v1/tracking-domains/setup`, needs `instance_settings.read`. */
  getTrackingDomainsSetup: {
    input: Record<string, never>;
    inputRequired: false;
    output: Schemas.TrackingDomainsSetup;
    errorStatus: 401 | 403;
  };
  /** Give a task back, saying why: `POST /v1/tasks/{taskId}/give-back`, needs `offers.update`. */
  giveBackTask: {
    input: {
      path: {
        taskId: string;
      };
      body: Schemas.GiveBackTask;
    };
    inputRequired: true;
    output: Schemas.TaskOutcome;
    errorStatus: 400 | 401 | 403;
  };
  /** Keep a task you are still working on: `POST /v1/tasks/{taskId}/hold`, needs `offers.update`. */
  holdTask: {
    input: {
      path: {
        taskId: string;
      };
      body: Schemas.TaskHold;
    };
    inputRequired: true;
    output: Schemas.TaskOutcome;
    errorStatus: 400 | 401 | 403;
  };
  /** Add do-not-contact domains from a CSV (such as a CRM's export): `POST /v1/campaigns/do-not-contact/import`, needs `campaigns.launch`. */
  importDoNotContact: {
    input: {
      body: Schemas.DoNotContactImport;
    };
    inputRequired: true;
    output: Schemas.DoNotContactImportResult;
    errorStatus: 400 | 401 | 403 | 422;
  };
  /** Ask an agent to suggest a change to a task type: `POST /v1/task-types/{typeId}/improve`, needs `offers.update`. */
  improveTaskType: {
    input: {
      path: {
        typeId: string;
      };
    };
    inputRequired: true;
    output: Schemas.CreatedTask;
    errorStatus: 401 | 403 | 404 | 422;
  };
  /** Get a one-time ticket to open the inbox's live updates: `POST /v1/live/tickets`, needs `threads.read_shared`. */
  issueLiveTicket: {
    input: Record<string, never>;
    inputRequired: false;
    output: Schemas.InboxLiveTicket;
    errorStatus: 401 | 403;
  };
  /** Launch a draft campaign once its mailboxes, domains and footer pass the checks: `POST /v1/campaigns/{id}/launch`, needs `campaigns.launch`. */
  launchCampaign: {
    input: {
      path: {
        id: string;
      };
    };
    inputRequired: true;
    output: Schemas.Campaign;
    errorStatus: 401 | 403 | 404 | 409 | 422;
  };
  /** Limit an agent to some types of task: `PUT /v1/task-agents/{agentId}/types`, needs `drafts.approve`. */
  limitTaskAgent: {
    input: {
      path: {
        agentId: string;
      };
      body: Schemas.TaskAgentLimit;
    };
    inputRequired: true;
    output: Schemas.TaskAgents;
    errorStatus: 400 | 401 | 403 | 404;
  };
  /** List the commitments suggested from messages we sent that wait for a person: `GET /v1/companies/{id}/account/suggestions`, needs `resources.read`. */
  listAccountSuggestions: {
    input: {
      path: {
        id: string;
      };
    };
    inputRequired: true;
    output: Schemas.AccountSuggestionList;
    errorStatus: 401 | 403 | 404;
  };
  /** List the workspace's API keys and the roles a new key may take: `GET /v1/api-keys`, needs `settings.update`. */
  listApiKeys: {
    input: {
      query?: {
        /** Only these fields of each item, separated by commas or repeated; `id` always comes too. All of them when left out. */
        fields?: (
          | "id"
          | "name"
          | "role"
          | "permissions"
          | "prefix"
          | "createdAt"
          | "createdBy"
          | "lastUsedAt"
          | "revokedAt"
        )[];
      };
    };
    inputRequired: false;
    output: Schemas.ApiKeyList;
    errorStatus: 401 | 403;
  };
  /** List the attributes the workspace records about companies, contacts and members: `GET /v1/attributes`, needs `resources.read`. */
  listAttributes: {
    input: {
      query?: {
        /** Only the attributes of one kind of record. */
        appliesTo?: "company" | "contact" | "member";
        /** `true` lists the archived items instead of the others. */
        archived?: "true" | "false";
        /** Only these fields of each item, separated by commas or repeated; `id` always comes too. All of them when left out. */
        fields?: (
          | "id"
          | "key"
          | "title"
          | "description"
          | "appliesTo"
          | "valueType"
          | "choices"
          | "archivedAt"
          | "changedBy"
          | "changedAt"
        )[];
      };
    };
    inputRequired: false;
    output: Schemas.AttributePage;
    errorStatus: 401 | 403;
  };
  /** List the workspace's Cal.com and Calendly connections: `GET /v1/booking-connections`, needs `settings.read`. */
  listBookingConnections: {
    input: Record<string, never>;
    inputRequired: false;
    output: Schemas.BookingConnectionList;
    errorStatus: 401 | 403;
  };
  /** The campaign's enrolments, newest first: `GET /v1/campaigns/{id}/enrollments`, needs `resources.read`. */
  listCampaignEnrollments: {
    input: {
      path: {
        id: string;
      };
      query?: {
        /** The `next` of the previous page. `cursor` replaces it. */
        before?: string;
        /** The `nextCursor` of the previous page. Keep the other fields as they were. */
        cursor?: string;
        /** Rows on the page. */
        limit?: number;
        /** `total` also answers how many rows match, on all pages together. */
        include?: "total";
        /** The order; a leading `-` reverses it, so `-createdAt` is newest first. */
        sort?: "createdAt" | "-createdAt";
        /** Only enrolments in this state. Repeat it for any of several. */
        status?:
          | ("active" | "paused" | "stopped" | "completed")
          | ("active" | "paused" | "stopped" | "completed")[];
        /** Only enrolments that send from this mailbox. Repeat it for any of several. */
        mailboxId?: string | string[];
        /** Only these fields of each item, separated by commas or repeated; `id` always comes too. All of them when left out. */
        fields?: (
          | "id"
          | "sequenceId"
          | "sequenceVersion"
          | "mailboxId"
          | "email"
          | "name"
          | "timeZone"
          | "status"
          | "pauseReason"
          | "resumeAt"
          | "stopReason"
          | "stepsSent"
          | "lastSentAt"
          | "createdAt"
          | "endedAt"
          | "needsALook"
          | "heldBy"
          | "nextAt"
        )[];
      };
    };
    inputRequired: true;
    output: Schemas.EnrolmentPage;
    errorStatus: 401 | 403 | 404;
  };
  /** The workspace's campaigns, newest first: `GET /v1/campaigns`, needs `resources.read`. */
  listCampaigns: {
    input: {
      query?: {
        /** The `next` of the previous page. `cursor` replaces it. */
        before?: string;
        /** The `nextCursor` of the previous page. Keep the other fields as they were. */
        cursor?: string;
        /** Rows on the page. */
        limit?: number;
        /** `total` also answers how many rows match, on all pages together. */
        include?: "total";
        /** The order; a leading `-` reverses it, so `-createdAt` is newest first. */
        sort?: "createdAt" | "-createdAt";
        /** Only campaigns in this state. Repeat it for any of several. */
        status?:
          | ("draft" | "active" | "paused" | "archived")
          | ("draft" | "active" | "paused" | "archived")[];
        /** Only campaigns to this persona. Repeat it for any of several. */
        personaId?: string | string[];
        /** Only campaigns with this offer. Repeat it for any of several. */
        offerId?: string | string[];
        /** Only these fields of each item, separated by commas or repeated; `id` always comes too. All of them when left out. */
        fields?: (
          | "id"
          | "name"
          | "status"
          | "offer"
          | "persona"
          | "sequence"
          | "launchedAt"
          | "pausedAt"
          | "archivedAt"
          | "endsOn"
          | "ended"
          | "createdAt"
          | "updatedAt"
        )[];
      };
    };
    inputRequired: false;
    output: Schemas.CampaignPage;
    errorStatus: 401 | 403;
  };
  /** The workspace's companies, newest first, optionally by site signal or a saved detail: `GET /v1/companies`, needs `resources.read`. */
  listCompanies: {
    input: {
      query?: {
        /** The `next` of the previous page. `cursor` replaces it. */
        before?: string;
        /** The `nextCursor` of the previous page. Keep the other fields as they were. */
        cursor?: string;
        /** Rows on the page. */
        limit?: number;
        /** `total` also answers how many rows match, on all pages together. */
        include?: "total";
        /** The order; a leading `-` reverses it, so `-createdAt` is newest first. */
        sort?: "createdAt" | "-createdAt" | "name" | "-name";
        /** `true` lists the archived items instead of the others. */
        archived?: "true" | "false";
        /** Only companies whose name or domain contains this, in any case. */
        q?: string;
        /** Only companies at this stage. Repeat it for any of several. */
        stage?:
          | (
              | "not_started"
              | "researching"
              | "needs_look"
              | "fits"
              | "not_a_fit"
              | "failed"
              | "do_not_contact"
            )
          | (
              | "not_started"
              | "researching"
              | "needs_look"
              | "fits"
              | "not_a_fit"
              | "failed"
              | "do_not_contact"
            )[];
        /** Only companies of this industry, written as the company has it. Repeat it for any of several. */
        industry?: string | string[];
        /** Only companies that came in this way. Repeat it for any of several. */
        source?:
          ("csv" | "domains" | "discovery" | "mail") | ("csv" | "domains" | "discovery" | "mail")[];
        /** Only companies this import added. Repeat it for any of several. */
        importId?: string | string[];
        /** Added at this time (ms since the epoch) or later. */
        addedSince?: number | null;
        /** Added before this time (ms since the epoch). */
        addedUntil?: number | null;
        /** Only these fields of each item, separated by commas or repeated; `id` always comes too. All of them when left out. */
        fields?: (
          | "id"
          | "name"
          | "domain"
          | "employees"
          | "industry"
          | "location"
          | "status"
          | "place"
          | "source"
          | "importId"
          | "addedBy"
          | "addedAt"
          | "archivedAt"
          | "people"
          | "signals"
          | "ownSignals"
        )[];
        /** Only companies whose latest research saw this site signal (CR-141), such as `google_ads`, or an own signal's id (CR-180). */
        signal?:
          | (
              | "google_ads"
              | "meta_pixel"
              | "linkedin_insight"
              | "tiktok_pixel"
              | "online_booking"
              | "live_chat"
              | "hiring_board"
              | "wordpress"
              | "shopify"
              | "wix"
              | "squarespace"
              | "webflow"
              | "hubspot"
              | "tag_manager"
            )
          | string;
        /** Only companies whose latest research read their pages and did not see this site signal, such as `online_booking`. Companies never researched, or not checked for an own signal yet, are left out. */
        withoutSignal?:
          | (
              | "google_ads"
              | "meta_pixel"
              | "linkedin_insight"
              | "tiktok_pixel"
              | "online_booking"
              | "live_chat"
              | "hiring_board"
              | "wordpress"
              | "shopify"
              | "wix"
              | "squarespace"
              | "webflow"
              | "hubspot"
              | "tag_manager"
            )
          | string;
        /** Only records with a value for this attribute (CR-261); with `attributeValue`, `attributeAtLeast` or `attributeAtMost`, only those whose value passes. */
        attribute?: string;
        /** The value of `attribute`: text and links match when they contain it, in any case; a number, a choice or `yes` and `no` match exactly. */
        attributeValue?: string;
        /** For a number attribute: this value or more. */
        attributeAtLeast?: number | null;
        /** For a number attribute: this value or less. */
        attributeAtMost?: number | null;
        /** Only records with no value for this attribute. */
        withoutAttribute?: string;
      };
    };
    inputRequired: false;
    output: Schemas.CompanyPage;
    errorStatus: 401 | 403 | 404 | 422;
  };
  /** A company's people's addresses, with where each came from and its last check: `GET /v1/contacts/emails`, needs `resources.read`. */
  listContactEmails: {
    input: {
      query: {
        /** The company whose people's addresses to list. */
        companyId: string;
        /** Only these fields of each item, separated by commas or repeated; `address` always comes too. All of them when left out. */
        fields?: (
          | "address"
          | "contactId"
          | "name"
          | "title"
          | "source"
          | "sourceDetail"
          | "status"
          | "reason"
          | "checks"
          | "foundAt"
          | "checkedAt"
          | "recheckDue"
          | "enrollable"
        )[];
      };
    };
    inputRequired: true;
    output: Schemas.ContactEmails;
    errorStatus: 401 | 403 | 404;
  };
  /** List the workspace's dead letters: `GET /v1/dead-letters`, needs `events.read`. */
  listDeadLetters: {
    input: {
      query?: {
        /** The `next` of the previous page. `cursor` replaces it. */
        before?: string;
        /** The `nextCursor` of the previous page. Keep the other fields as they were. */
        cursor?: string;
        /** Rows on the page. */
        limit?: number;
        /** The order; a leading `-` reverses it, so `-createdAt` is newest first. */
        sort?: "recordedAt" | "-recordedAt";
        /** Unresolved dead letters have not been replayed. */
        status?: "unresolved" | "replayed" | "all";
        /** Only these fields of each item, separated by commas or repeated; `id` always comes too. All of them when left out. */
        fields?: (
          | "id"
          | "eventId"
          | "handler"
          | "eventType"
          | "errorCode"
          | "errorMessage"
          | "attempts"
          | "firstFailedAt"
          | "lastFailedAt"
          | "replayedAt"
          | "correlationId"
          | "replayable"
        )[];
      };
    };
    inputRequired: false;
    output: Schemas.DeadLetterPage;
    errorStatus: 400 | 401 | 403;
  };
  /** The workspace's do-not-contact domains, in domain order: `GET /v1/campaigns/do-not-contact`, needs `resources.read`. */
  listDoNotContact: {
    input: {
      query?: {
        /** The `next` of the previous page. `cursor` replaces it. */
        after?: string;
        /** The `nextCursor` of the previous page. Keep the other fields as they were. */
        cursor?: string;
        /** Rows on the page. */
        limit?: number;
        /** `total` also answers how many rows match, on all pages together. */
        include?: "total";
        /** The order; a leading `-` reverses it, so `-createdAt` is newest first. */
        sort?: "domain" | "-domain";
        /** Only these fields of each item, separated by commas or repeated; `domain` always comes too. All of them when left out. */
        fields?: ("domain" | "source" | "addedAt")[];
      };
    };
    inputRequired: false;
    output: Schemas.DoNotContactPage;
    errorStatus: 401 | 403;
  };
  /** List a draft's versions, newest first: `GET /v1/drafts/{id}/versions`, needs `threads.read_shared`. */
  listDraftVersions: {
    input: {
      path: {
        id: string;
      };
      query?: {
        /** The `next` of the previous page. `cursor` replaces it. */
        before?: number;
        /** The `nextCursor` of the previous page. Keep the other fields as they were. */
        cursor?: string;
        /** Rows on the page. */
        limit?: number;
        /** The order; a leading `-` reverses it, so `-createdAt` is newest first. */
        sort?: "version" | "-version";
        /** Only these fields of each item, separated by commas or repeated; `version` always comes too. All of them when left out. */
        fields?: (
          | "version"
          | "attempt"
          | "status"
          | "body"
          | "details"
          | "failedChecks"
          | "instruction"
          | "provider"
          | "model"
          | "promptVersion"
          | "requestedBy"
          | "createdAt"
        )[];
      };
    };
    inputRequired: true;
    output: Schemas.DraftVersionPage;
    errorStatus: 400 | 401 | 403 | 404;
  };
  /** First emails that can be approved together, and the newest groups: `GET /v1/email-groups`, needs `resources.read`. */
  listEmailGroups: {
    input: Record<string, never>;
    inputRequired: false;
    output: Schemas.EmailGroups;
    errorStatus: 400 | 401 | 403;
  };
  /** A sequence's enrolments, newest first: `GET /v1/sequences/{id}/enrollments`, needs `resources.read`. */
  listEnrollments: {
    input: {
      path: {
        id: string;
      };
      query?: {
        /** The `next` of the previous page. `cursor` replaces it. */
        before?: string;
        /** The `nextCursor` of the previous page. Keep the other fields as they were. */
        cursor?: string;
        /** Rows on the page. */
        limit?: number;
        /** `total` also answers how many rows match, on all pages together. */
        include?: "total";
        /** The order; a leading `-` reverses it, so `-createdAt` is newest first. */
        sort?: "createdAt" | "-createdAt";
        /** Only enrolments in this state. Repeat it for any of several. */
        status?:
          | ("active" | "paused" | "stopped" | "completed")
          | ("active" | "paused" | "stopped" | "completed")[];
        /** Only enrolments that send from this mailbox. Repeat it for any of several. */
        mailboxId?: string | string[];
        /** Only these fields of each item, separated by commas or repeated; `id` always comes too. All of them when left out. */
        fields?: (
          | "id"
          | "sequenceId"
          | "sequenceVersion"
          | "mailboxId"
          | "email"
          | "name"
          | "timeZone"
          | "status"
          | "pauseReason"
          | "resumeAt"
          | "stopReason"
          | "stepsSent"
          | "lastSentAt"
          | "createdAt"
          | "endedAt"
          | "needsALook"
          | "heldBy"
          | "nextAt"
        )[];
      };
    };
    inputRequired: true;
    output: Schemas.EnrolmentPage;
    errorStatus: 401 | 403 | 404;
  };
  /** Files of older events that left the live event log: `GET /v1/events/archives`, needs `events.read`. */
  listEventArchives: {
    input: {
      query?: {
        /** The `nextCursor` of the previous page. Keep the other fields as they were. */
        cursor?: string;
        /** Rows on the page. */
        limit?: number;
        /** The order; a leading `-` reverses it, so `-createdAt` is newest first. */
        sort?: "until" | "-until";
        /** With events recorded at or after. */
        since?: string;
        /** With events recorded before. */
        until?: string;
        /** Only these fields of each item, separated by commas or repeated; `id` always comes too. All of them when left out. */
        fields?: ("id" | "from" | "until" | "events" | "bytes")[];
      };
    };
    inputRequired: false;
    output: Schemas.EventArchiveList;
    errorStatus: 400 | 401 | 403;
  };
  /** Search the workspace's events: `GET /v1/events`, needs `events.read`. */
  listEvents: {
    input: {
      query?: {
        /** The `next` of the previous page. `cursor` replaces it. */
        before?: string;
        /** The `nextCursor` of the previous page. Keep the other fields as they were. */
        cursor?: string;
        /** Rows on the page. */
        limit?: number;
        /** The order; a leading `-` reverses it, so `-createdAt` is newest first. */
        sort?: "recordedAt" | "-recordedAt";
        /** Only this chain of events. */
        correlationId?: string;
        /** Only events about this id. */
        subject?: string;
        type?: string;
        /** Recorded at or after. */
        since?: string;
        /** Recorded before. */
        until?: string;
        /** Only these fields of each item, separated by commas or repeated; `id` always comes too. All of them when left out. */
        fields?: (
          | "id"
          | "type"
          | "version"
          | "occurredAt"
          | "recordedAt"
          | "dispatchedAt"
          | "workspaceId"
          | "subject"
          | "actor"
          | "correlationId"
          | "causationId"
          | "payload"
        )[];
      };
    };
    inputRequired: false;
    output: Schemas.EventPage;
    errorStatus: 400 | 401 | 403;
  };
  /** The workspace's latest exports, newest first (at most EXPORTS_LISTED): `GET /v1/exports`, needs `data.export`. */
  listExports: {
    input: Record<string, never>;
    inputRequired: false;
    output: Schemas.DataExports;
    errorStatus: 401 | 403;
  };
  /** The goals an offer can have: the ready-made ones and the workspace's own: `GET /v1/goals`, needs `resources.read`. */
  listGoals: {
    input: {
      query?: {
        /** `true` lists the archived items instead of the others. */
        archived?: "true" | "false";
        /** Only these fields of each item, separated by commas or repeated; `id` always comes too. All of them when left out. */
        fields?: (
          | "key"
          | "name"
          | "sells"
          | "want"
          | "lookFor"
          | "wins"
          | "keeps"
          | "ready"
          | "archivedAt"
          | "changedBy"
          | "changedAt"
        )[];
      };
    };
    inputRequired: false;
    output: Schemas.GoalPage;
    errorStatus: 401 | 403;
  };
  /** The workspace's latest imports, newest first: `GET /v1/imports`, needs `resources.read`. */
  listImports: {
    input: {
      query?: {
        /** Only these fields of each item, separated by commas or repeated; `id` always comes too. All of them when left out. */
        fields?: (
          | "id"
          | "source"
          | "fileName"
          | "mapping"
          | "rows"
          | "companiesAdded"
          | "contactsAdded"
          | "skipped"
          | "skippedCount"
          | "status"
          | "rowsDone"
          | "failureCode"
          | "importedBy"
          | "importedAt"
        )[];
      };
    };
    inputRequired: false;
    output: Schemas.ImportList;
    errorStatus: 401 | 403;
  };
  /** List the instance's provider apps: `GET /v1/provider-apps/instance`, needs `instance_settings.read`. */
  listInstanceProviderApps: {
    input: Record<string, never>;
    inputRequired: false;
    output: Schemas.ProviderAppList;
    errorStatus: 401 | 403;
  };
  /** The persona templates every workspace may start from: `GET /v1/template-library/personas`, needs `resources.read`. */
  listLibraryPersonas: {
    input: {
      query?: {
        /** Only this industry's templates (its playbook), compared without case. */
        industry?: string;
        /** Only templates for this goal, by its key, such as `partner`. */
        goal?: string;
        /** Only these fields of each item, separated by commas or repeated; `id` always comes too. All of them when left out. */
        fields?: ("id" | "name" | "description" | "industry" | "goal" | "kind" | "persona")[];
      };
    };
    inputRequired: false;
    output: Schemas.PersonaTemplateList;
    errorStatus: 401 | 403 | 503;
  };
  /** The sequence templates every workspace may start from: `GET /v1/template-library/sequences`, needs `resources.read`. */
  listLibrarySequences: {
    input: {
      query?: {
        /** Only this industry's templates (its playbook), compared without case. */
        industry?: string;
        /** Only templates for this goal, by its key, such as `partner`. */
        goal?: string;
        /** Only these fields of each item, separated by commas or repeated; `id` always comes too. All of them when left out. */
        fields?: ("id" | "name" | "description" | "industry" | "goal" | "kind" | "steps")[];
      };
    };
    inputRequired: false;
    output: Schemas.SequenceTemplateList;
    errorStatus: 401 | 403 | 503;
  };
  /** List the mailboxes you connected and the ones shared with the workspace: `GET /v1/mailboxes`, needs `resources.read`. */
  listMailboxes: {
    input: {
      query?: {
        /** Only these fields of each item, separated by commas or repeated; `id` always comes too. All of them when left out. */
        fields?: (
          | "id"
          | "address"
          | "displayName"
          | "provider"
          | "providerAppId"
          | "visibility"
          | "mine"
          | "status"
          | "connectedAt"
        )[];
      };
    };
    inputRequired: false;
    output: Schemas.MailboxList;
    errorStatus: 401 | 403;
  };
  /** People added to companies after their research, who have no first email yet: `GET /v1/personas/{id}/new-people`, needs `resources.read`. */
  listNewPeople: {
    input: {
      path: {
        id: string;
      };
    };
    inputRequired: true;
    output: Schemas.NewPeople;
    errorStatus: 401 | 403 | 404;
  };
  /** The workspace's offers, newest first: `GET /v1/offers`, needs `resources.read`. */
  listOffers: {
    input: {
      query?: {
        /** The `next` of the previous page. `cursor` replaces it. */
        before?: string;
        /** The `nextCursor` of the previous page. Keep the other fields as they were. */
        cursor?: string;
        /** Rows on the page. */
        limit?: number;
        /** `total` also answers how many rows match, on all pages together. */
        include?: "total";
        /** The order; a leading `-` reverses it, so `-createdAt` is newest first. */
        sort?: "createdAt" | "-createdAt";
        /** `true` lists the archived items instead of the others. */
        archived?: "true" | "false";
        /** Only these fields of each item, separated by commas or repeated; `id` always comes too. All of them when left out. */
        fields?: ("id" | "name" | "version" | "usedForDrafts" | "updatedAt" | "archivedAt")[];
      };
    };
    inputRequired: false;
    output: Schemas.OfferPage;
    errorStatus: 401 | 403;
  };
  /** List the items of members who left, waiting for a new owner: `GET /v1/ownership/transfers`, needs `ownership.manage`. */
  listPendingTransfers: {
    input: {
      query?: {
        /** The `next` of the previous page. `cursor` replaces it. */
        after?: string;
        /** The `nextCursor` of the previous page. Keep the other fields as they were. */
        cursor?: string;
        /** Rows on the page. */
        limit?: number;
        /** The order; a leading `-` reverses it, so `-createdAt` is newest first. */
        sort?: "id" | "-id";
        /** Only these fields of each item, separated by commas or repeated; `type` and `id` always come too. All of them when left out. */
        fields?: ("type" | "id" | "scope" | "ownerId" | "state" | "label")[];
      };
    };
    inputRequired: false;
    output: Schemas.TransferPage;
    errorStatus: 400 | 401 | 403;
  };
  /** Everyone the workspace knows, newest first, with where each stands and why: `GET /v1/places`, needs `resources.read`. */
  listPeople: {
    input: {
      query?: {
        /** Only people at this stage. Repeat it for any of several. */
        stage?:
          | (
              | "not_started"
              | "researching"
              | "writing"
              | "in_review"
              | "queued"
              | "in_sequence"
              | "paused"
              | "replied"
              | "finished"
              | "stopped"
              | "left_out"
            )
          | (
              | "not_started"
              | "researching"
              | "writing"
              | "in_review"
              | "queued"
              | "in_sequence"
              | "paused"
              | "replied"
              | "finished"
              | "stopped"
              | "left_out"
            )[];
        companyId?: string;
        /** Only people whose name, address or company contains this, in any case. */
        q?: string;
        /** Only records with a value for this attribute (CR-261); with `attributeValue`, `attributeAtLeast` or `attributeAtMost`, only those whose value passes. */
        attribute?: string;
        /** The value of `attribute`: text and links match when they contain it, in any case; a number, a choice or `yes` and `no` match exactly. */
        attributeValue?: string;
        /** For a number attribute: this value or more. */
        attributeAtLeast?: number | null;
        /** For a number attribute: this value or less. */
        attributeAtMost?: number | null;
        /** Only records with no value for this attribute. */
        withoutAttribute?: string;
        /** The `next` of the previous page. `cursor` replaces it. */
        before?: string;
        /** The `nextCursor` of the previous page. Keep the other fields as they were. */
        cursor?: string;
        /** Rows on the page. */
        limit?: number;
        /** Only these fields of each item, separated by commas or repeated; `id` always comes too. All of them when left out. */
        fields?: (
          | "id"
          | "contactId"
          | "name"
          | "title"
          | "email"
          | "companyId"
          | "companyName"
          | "stage"
          | "reason"
          | "detail"
          | "nextAt"
          | "timeZone"
          | "enrollmentId"
          | "sequenceId"
          | "campaignId"
          | "campaignName"
          | "taskId"
          | "needsALook"
        )[];
      };
    };
    inputRequired: false;
    output: Schemas.PeoplePage;
    errorStatus: 401 | 403 | 404 | 422;
  };
  /** The personas you may see: your own and the shared ones: `GET /v1/personas`, needs `resources.read`. */
  listPersonas: {
    input: {
      query?: {
        /** The `next` of the previous page. `cursor` replaces it. */
        after?: string;
        /** The `nextCursor` of the previous page. Keep the other fields as they were. */
        cursor?: string;
        /** Rows on the page. */
        limit?: number;
        /** `true` lists the archived items instead of the others. */
        archived?: "true" | "false";
        /** Only these fields of each item, separated by commas or repeated; `id` always comes too. All of them when left out. */
        fields?: (
          "id" | "name" | "version" | "offer" | "scope" | "mine" | "updatedAt" | "archivedAt"
        )[];
      };
    };
    inputRequired: false;
    output: Schemas.PersonaPage;
    errorStatus: 401 | 403;
  };
  /** Where a mailbox's placement tests landed: `GET /v1/mailboxes/{id}/placement-tests`, needs `resources.read`. */
  listPlacementTests: {
    input: {
      path: {
        id: string;
      };
      query?: {
        /** Only these fields of each item, separated by commas or repeated; `id` always comes too. All of them when left out. */
        fields?: ("id" | "mailboxId" | "subject" | "sentAt" | "finished" | "copies")[];
      };
    };
    inputRequired: true;
    output: Schemas.PlacementTestList;
    errorStatus: 401 | 403 | 404;
  };
  /** List the provider apps this workspace may use: `GET /v1/provider-apps`, needs `settings.read`. */
  listProviderApps: {
    input: Record<string, never>;
    inputRequired: false;
    output: Schemas.ProviderAppList;
    errorStatus: 401 | 403;
  };
  /** The companies fit scoring rejected, newest first, each with its reason: `GET /v1/fit/rejected`, needs `resources.read`. */
  listRejectedCompanies: {
    input: {
      query?: {
        /** The `next` of the previous page. `cursor` replaces it. */
        before?: string;
        /** The `nextCursor` of the previous page. Keep the other fields as they were. */
        cursor?: string;
        /** Rows on the page. */
        limit?: number;
        /** The order; a leading `-` reverses it, so `-createdAt` is newest first. */
        sort?: "companyCreatedAt" | "-companyCreatedAt";
        /** Only companies rejected for this persona. Repeat it for any of several. */
        personaId?: string | string[];
        /** Only these fields of each item, separated by commas or repeated; `companyId` and `personaId` always come too. All of them when left out. */
        fields?: (
          | "companyId"
          | "personaId"
          | "personaVersion"
          | "runId"
          | "status"
          | "source"
          | "score"
          | "threshold"
          | "rule"
          | "reason"
          | "scoredAt"
          | "movedBackBy"
          | "movedBackAt"
          | "companyName"
          | "companyDomain"
          | "personaName"
        )[];
      };
    };
    inputRequired: false;
    output: Schemas.RejectedCompanies;
    errorStatus: 401 | 403;
  };
  /** List the resources of a kind you may see: `GET /v1/resources`, needs `resources.read`. */
  listResources: {
    input: {
      query: {
        /** The kind of resource to list. */
        type: "mailbox" | "persona" | "offer" | "provider_app";
        /** The `next` of the previous page. `cursor` replaces it. */
        after?: string;
        /** The `nextCursor` of the previous page. Keep the other fields as they were. */
        cursor?: string;
        /** Rows on the page. */
        limit?: number;
        /** Only these fields of each item, separated by commas or repeated; `type` and `id` always come too. All of them when left out. */
        fields?: ("type" | "id" | "scope" | "ownerId" | "state" | "access")[];
      };
    };
    inputRequired: true;
    output: Schemas.ResourcePage;
    errorStatus: 400 | 401 | 403;
  };
  /** The threads behind one result, newest first: `GET /v1/results/threads`, needs `threads.read_shared`. */
  listResultThreads: {
    input: {
      query: {
        /** One campaign; every campaign when left out. */
        campaignId?: string;
        /** UTC days counted back from today, today included. */
        days?: number;
        dimension:
          "total" | "persona" | "angle" | "why_now" | "subject" | "step" | "mailbox" | "model";
        /** The group's `key`. */
        key: string;
        measure:
          | "sent"
          | "replied"
          | "positive"
          | "unsubscribed"
          | "bounced"
          | "meetings"
          | "drafts"
          | "unedited";
        /** The `next` of the previous page. `cursor` replaces it. */
        offset?: number | null;
        /** The `nextCursor` of the previous page. Keep the other fields as they were. */
        cursor?: string;
        /** Rows on the page. */
        limit?: number;
        /** Only these fields of each item, separated by commas or repeated; `enrollmentId` and `threadId` always come too. All of them when left out. */
        fields?: (
          | "enrollmentId"
          | "threadId"
          | "contactId"
          | "companyId"
          | "mailboxId"
          | "intent"
          | "at"
          | "readable"
        )[];
      };
    };
    inputRequired: true;
    output: Schemas.ResultThreadPage;
    errorStatus: 400 | 401 | 403;
  };
  /** Researched contacts waiting for review, the best-fitting companies first: `GET /v1/review`, needs `resources.read`. */
  listReviewQueue: {
    input: {
      query?: {
        /** The `next` of the previous page. `cursor` replaces it. */
        offset?: number | null;
        /** The `nextCursor` of the previous page. Keep the other fields as they were. */
        cursor?: string;
        /** Rows on the page. */
        limit?: number;
        /** The order; a leading `-` reverses it, so `-createdAt` is newest first. */
        sort?: "score" | "-score";
        /** Only first emails for this persona. Repeat it for any of several. */
        personaId?: string | string[];
        /** Only these fields of each item, separated by commas or repeated; `contactId` and `runId` always come too. All of them when left out. */
        fields?: (
          | "contactId"
          | "companyId"
          | "runId"
          | "personaId"
          | "personaName"
          | "companyName"
          | "contactName"
          | "title"
          | "email"
          | "score"
          | "status"
        )[];
      };
    };
    inputRequired: false;
    output: Schemas.ReviewQueue;
    errorStatus: 401 | 403;
  };
  /** List your saved inbox views: `GET /v1/saved-views`, needs `threads.read_shared`. */
  listSavedViews: {
    input: Record<string, never>;
    inputRequired: false;
    output: Schemas.InboxSavedViews;
    errorStatus: 401 | 403;
  };
  /** Each mailbox's sender details: `GET /v1/mailboxes/sender-details`, needs `resources.read`. */
  listSenderDetails: {
    input: Record<string, never>;
    inputRequired: false;
    output: Schemas.SenderDetailsList;
    errorStatus: 401 | 403;
  };
  /** List the workspace's sending domains and their DNS checks: `GET /v1/domains`, needs `settings.read`. */
  listSendingDomains: {
    input: {
      query?: {
        /** Only these fields of each item, separated by commas or repeated; `id` always comes too. All of them when left out. */
        fields?: (
          | "id"
          | "domain"
          | "status"
          | "dkimSelector"
          | "checkedAt"
          | "failingSince"
          | "main"
          | "sendsPaused"
          | "mailboxes"
          | "delivery"
          | "records"
          | "blocklists"
        )[];
      };
    };
    inputRequired: false;
    output: Schemas.SendingDomainList;
    errorStatus: 401 | 403;
  };
  /** The workspace's sequences, newest first: `GET /v1/sequences`, needs `resources.read`. */
  listSequences: {
    input: {
      query?: {
        /** The `next` of the previous page. `cursor` replaces it. */
        before?: string;
        /** The `nextCursor` of the previous page. Keep the other fields as they were. */
        cursor?: string;
        /** Rows on the page. */
        limit?: number;
        /** `total` also answers how many rows match, on all pages together. */
        include?: "total";
        /** The order; a leading `-` reverses it, so `-createdAt` is newest first. */
        sort?: "createdAt" | "-createdAt";
        /** `true` lists the archived items instead of the others. */
        archived?: "true" | "false";
        /** Only these fields of each item, separated by commas or repeated; `id` always comes too. All of them when left out. */
        fields?: ("id" | "name" | "version" | "updatedAt" | "archivedAt")[];
      };
    };
    inputRequired: false;
    output: Schemas.SequencePage;
    errorStatus: 401 | 403;
  };
  /** Your email signature, and each mailbox's: `GET /v1/mailboxes/signatures`, needs `resources.read`. */
  listSignatures: {
    input: Record<string, never>;
    inputRequired: false;
    output: Schemas.SignatureList;
    errorStatus: 401 | 403;
  };
  /** List the site signals the workspace defined for its own product: `GET /v1/site-signals`, needs `resources.read`. */
  listSiteSignals: {
    input: {
      query?: {
        /** Only these fields of each item, separated by commas or repeated; `id` always comes too. All of them when left out. */
        fields?: (
          | "id"
          | "name"
          | "words"
          | "addresses"
          | "inFirstEmails"
          | "version"
          | "changedBy"
          | "changedAt"
        )[];
      };
    };
    inputRequired: false;
    output: Schemas.OwnSiteSignalPage;
    errorStatus: 401 | 403;
  };
  /** Messages stuck in sending (Needs a look) in a thread or under some idempotency keys: `GET /v1/sends/stuck`, needs `threads.read_shared`. */
  listStuckSends: {
    input: {
      query?: {
        threadId?: string;
        /** Idempotency keys, comma-separated (`<enrolment>:<step>`, `<draft>:<version>`). */
        keys?: string;
      };
    };
    inputRequired: false;
    output: Schemas.StuckSends;
    errorStatus: 400 | 401 | 403;
  };
  /** See the agents at work: what each does now, and what is paused: `GET /v1/task-agents`, needs `resources.read`. */
  listTaskAgents: {
    input: {
      query?: {
        /** Only these fields of each item, separated by commas or repeated; `id` always comes too. All of them when left out. */
        fields?: (
          | "id"
          | "name"
          | "userId"
          | "tools"
          | "typeIds"
          | "state"
          | "pausedAt"
          | "pausedBy"
          | "lastSeenAt"
          | "scheduled"
          | "tasks"
          | "doneToday"
          | "sentBackToday"
        )[];
      };
    };
    inputRequired: false;
    output: Schemas.TaskAgents;
    errorStatus: 401 | 403;
  };
  /** List the rules that add tasks: when, only if and do: `GET /v1/task-rules`, needs `resources.read`. */
  listTaskRules: {
    input: {
      query?: {
        /** Only these fields of each item, separated by commas or repeated; `id` always comes too. All of them when left out. */
        fields?: (
          | "name"
          | "start"
          | "labels"
          | "wantsToSee"
          | "personaIds"
          | "campaignIds"
          | "steps"
          | "askFirst"
          | "perDay"
          | "waitDays"
          | "answerWaitsHours"
          | "id"
          | "key"
          | "version"
          | "on"
          | "changedBy"
          | "changedAt"
          | "today"
          | "last"
        )[];
      };
    };
    inputRequired: false;
    output: Schemas.TaskRulePage;
    errorStatus: 401 | 403;
  };
  /** List a task type's versions with how their tasks turned out: `GET /v1/task-types/{typeId}/versions`, needs `resources.read`. */
  listTaskTypeVersions: {
    input: {
      path: {
        typeId: string;
      };
    };
    inputRequired: true;
    output: Schemas.TaskTypeVersionPage;
    errorStatus: 401 | 403 | 404;
  };
  /** List the task types: what each asks for, returns and needs: `GET /v1/task-types`, needs `resources.read`. */
  listTaskTypes: {
    input: {
      query?: {
        /** Only these fields of each item, separated by commas or repeated; `id` always comes too. All of them when left out. */
        fields?: (
          | "name"
          | "description"
          | "guide"
          | "fields"
          | "tools"
          | "approval"
          | "priority"
          | "holdMinutes"
          | "paid"
          | "small"
          | "id"
          | "key"
          | "version"
          | "on"
          | "addable"
          | "needed"
          | "changedBy"
          | "changedAt"
        )[];
      };
    };
    inputRequired: false;
    output: Schemas.TaskTypePage;
    errorStatus: 401 | 403;
  };
  /** List tasks: what needs you, is in progress, waits or is done: `GET /v1/tasks`, needs `resources.read`. */
  listTasks: {
    input: {
      query?: {
        group?: "needs_you" | "in_progress" | "waiting" | "done";
        typeId?: string;
        companyId?: string;
        contactId?: string;
        threadId?: string;
        /** The `next` of the previous page. `cursor` replaces it. */
        page?: number;
        /** The `nextCursor` of the previous page. Keep the other fields as they were. */
        cursor?: string;
        /** Rows on the page. */
        limit?: number;
        /** Only these fields of each item, separated by commas or repeated; `id` always comes too. All of them when left out. */
        fields?: (
          | "id"
          | "type"
          | "title"
          | "status"
          | "group"
          | "blockedReason"
          | "priority"
          | "dueAt"
          | "companyId"
          | "contactId"
          | "threadId"
          | "tools"
          | "needsApproval"
          | "forProspect"
          | "agent"
          | "userId"
          | "waitsFor"
          | "heldUntil"
          | "retryAt"
          | "attempt"
          | "failures"
          | "skipped"
          | "agentNote"
          | "version"
          | "createdBy"
          | "createdByAgent"
          | "createdAt"
          | "updatedAt"
          | "finishedAt"
        )[];
      };
    };
    inputRequired: false;
    output: Schemas.TaskPage;
    errorStatus: 400 | 401 | 403;
  };
  /** List the threads of the mailboxes you may read, newest first: `GET /v1/threads`, needs `threads.read_shared`. */
  listThreads: {
    input: {
      query?: {
        /** My inbox (your mailboxes), Team (shared mailboxes) or All (everything you may see). */
        view?: "mine" | "team" | "all";
        /** Only this mailbox. */
        mailboxId?: string;
        /** `all`, `needs_reply`, `needs_review` (Needs a look) or one intent. */
        filter?:
          | "all"
          | "needs_reply"
          | "needs_review"
          | "interested"
          | "meeting_request"
          | "question"
          | "objection"
          | "not_now"
          | "not_interested"
          | "out_of_office"
          | "referral"
          | "wrong_person"
          | "unsubscribe"
          | "auto_reply"
          | "bounce";
        /** `me`: only the threads assigned to you (the counts leave this out). */
        assigned?: "me";
        /** The `next` of the previous page. `cursor` replaces it. */
        before?: string;
        /** The `nextCursor` of the previous page. Keep the other fields as they were. */
        cursor?: string;
        /** Rows on the page. */
        limit?: number;
        /** The order; a leading `-` reverses it, so `-createdAt` is newest first. */
        sort?: "lastActivityAt" | "-lastActivityAt";
        /** Only these fields of each item, separated by commas or repeated; `id` always comes too. All of them when left out. */
        fields?: (
          | "id"
          | "mailboxId"
          | "subject"
          | "participants"
          | "contactId"
          | "companyId"
          | "lastActivityAt"
          | "lastInboundAt"
          | "lastDirection"
          | "messageCount"
          | "intent"
          | "triageStatus"
          | "needsReply"
          | "assignedTo"
          | "reply"
        )[];
      };
    };
    inputRequired: false;
    output: Schemas.InboxThreadPage;
    errorStatus: 400 | 401 | 403;
  };
  /** List the tracking controls of the workspace's campaigns and of its sequences' current steps: `GET /v1/tracking/controls`, needs `resources.read`. */
  listTrackingControls: {
    input: Record<string, never>;
    inputRequired: false;
    output: Schemas.TrackingControlList;
    errorStatus: 401 | 403;
  };
  /** List the workspace's tracking domains and the CNAME record each needs: `GET /v1/tracking-domains`, needs `settings.read`. */
  listTrackingDomains: {
    input: {
      query?: {
        /** Only these fields of each item, separated by commas or repeated; `id` always comes too. All of them when left out. */
        fields?: (
          | "id"
          | "hostname"
          | "websiteUrl"
          | "status"
          | "problem"
          | "hostnameStatus"
          | "certificateStatus"
          | "checkedAt"
          | "activeSince"
          | "pausedSince"
          | "cname"
          | "tracking"
        )[];
      };
    };
    inputRequired: false;
    output: Schemas.TrackingDomainList;
    errorStatus: 401 | 403;
  };
  /** Sequence emails that are due and not sent yet, soonest first: `GET /v1/send-queue`, needs `resources.read`. */
  listWaitingEmails: {
    input: {
      query?: {
        /** Only these fields of each item, separated by commas or repeated; `enrollmentId` always comes too. All of them when left out. */
        fields?: (
          | "enrollmentId"
          | "sequenceId"
          | "campaignId"
          | "campaignName"
          | "name"
          | "email"
          | "timeZone"
          | "mailboxId"
          | "mailboxAddress"
          | "step"
          | "waitsFor"
          | "expectedAt"
        )[];
      };
    };
    inputRequired: false;
    output: Schemas.WaitingEmails;
    errorStatus: 401 | 403;
  };
  /** List the drafts waiting for approval in shared mailboxes: `GET /v1/drafts/waiting`, needs `drafts.approve_shared`. */
  listWaitingSharedDrafts: {
    input: {
      query?: {
        /** The `next` of the previous page. `cursor` replaces it. */
        before?: number | null;
        /** The `nextCursor` of the previous page. Keep the other fields as they were. */
        cursor?: string;
        /** Rows on the page. */
        limit?: number;
        /** `total` also answers how many rows match, on all pages together. */
        include?: "total";
        /** The order; a leading `-` reverses it, so `-createdAt` is newest first. */
        sort?: "updatedAt" | "-updatedAt";
        /** Only drafts that would leave from this mailbox. Repeat it for any of several. */
        mailboxId?: string | string[];
        /** Only these fields of each item, separated by commas or repeated; `id` always comes too. All of them when left out. */
        fields?: ("id" | "threadId" | "mailboxId" | "intent" | "version" | "updatedAt")[];
      };
    };
    inputRequired: false;
    output: Schemas.WaitingDraftPage;
    errorStatus: 400 | 401 | 403;
  };
  /** List an endpoint's deliveries, newest first: `GET /v1/webhook-endpoints/{id}/deliveries`, needs `settings.update`. */
  listWebhookDeliveries: {
    input: {
      path: {
        id: string;
      };
      query?: {
        /** The `next` of the previous page. `cursor` replaces it. */
        before?: string;
        /** The `nextCursor` of the previous page. Keep the other fields as they were. */
        cursor?: string;
        /** Rows on the page. */
        limit?: number;
        /** `total` also answers how many rows match, on all pages together. */
        include?: "total";
        /** The order; a leading `-` reverses it, so `-createdAt` is newest first. */
        sort?: "createdAt" | "-createdAt";
        /** Only deliveries in this state. Repeat it for any of several. */
        status?:
          | ("pending" | "retrying" | "delivered" | "failed")
          | ("pending" | "retrying" | "delivered" | "failed")[];
        /** Only deliveries of this event. Repeat it for any of several. */
        eventType?: string | string[];
        /** Only these fields of each item, separated by commas or repeated; `id` always comes too. All of them when left out. */
        fields?: (
          | "id"
          | "endpointId"
          | "eventId"
          | "eventType"
          | "status"
          | "attempts"
          | "responseStatus"
          | "error"
          | "createdAt"
          | "lastAttemptAt"
          | "nextAttemptAt"
          | "deliveredAt"
          | "replayOf"
        )[];
      };
    };
    inputRequired: true;
    output: Schemas.WebhookDeliveryList;
    errorStatus: 401 | 403 | 404;
  };
  /** List the workspace's webhook endpoints and the event types offered: `GET /v1/webhook-endpoints`, needs `settings.update`. */
  listWebhookEndpoints: {
    input: {
      query?: {
        /** Only these fields of each item, separated by commas or repeated; `id` always comes too. All of them when left out. */
        fields?: (
          | "id"
          | "url"
          | "description"
          | "events"
          | "enabled"
          | "failingSince"
          | "disabledReason"
          | "secretLast4"
          | "createdAt"
          | "createdBy"
        )[];
      };
    };
    inputRequired: false;
    output: Schemas.WebhookEndpointList;
    errorStatus: 401 | 403;
  };
  /** What came of outreach, and what is still waited for, newest first: `GET /v1/wins`, needs `resources.read`. */
  listWins: {
    input: {
      query?: {
        /** The `nextCursor` of the previous page. Keep the other fields as they were. */
        cursor?: string;
        /** Rows on the page. */
        limit?: number;
        /** `total` also answers how many rows match, on all pages together. */
        include?: "total";
        /** The order; a leading `-` reverses it, so `-createdAt` is newest first. */
        sort?: "createdAt" | "-createdAt";
        /** Wins at this company. Repeat it for any of several. */
        companyId?: string | string[];
        /** Wins with this person. Repeat it for any of several. */
        contactId?: string | string[];
        /** Wins for this goal. Repeat it for any of several. */
        goal?: string | string[];
        /** This win of the goal. Repeat it for any of several. */
        win?: string | string[];
        /** `waiting` (not true yet), `won`, `lost` (was true, is no longer) or `undone`. Repeat it for any of several. */
        status?:
          ("waiting" | "won" | "lost" | "undone") | ("waiting" | "won" | "lost" | "undone")[];
        /** Only these fields of each item, separated by commas or repeated; `id` always comes too. All of them when left out. */
        fields?: (
          | "id"
          | "companyId"
          | "contactId"
          | "goal"
          | "goalName"
          | "win"
          | "winName"
          | "status"
          | "occurrence"
          | "link"
          | "note"
          | "campaignId"
          | "personaId"
          | "wonAt"
          | "checkedAt"
          | "nextCheckAt"
          | "recordedBy"
          | "createdAt"
        )[];
      };
    };
    inputRequired: false;
    output: Schemas.WinPage;
    errorStatus: 401 | 403;
  };
  /** Mark a calibration sample company a fit or not a fit: `PUT /v1/personas/{id}/calibration/marks/{companyId}`, needs `offers.update`. */
  markCalibrationCompany: {
    input: {
      path: {
        id: string;
        companyId: string;
      };
      body: Schemas.CalibrationMarkInput;
    };
    inputRequired: true;
    output: Schemas.Calibration;
    errorStatus: 400 | 401 | 403 | 404;
  };
  /** Move a rejected company back: accepted by a person, its reason kept: `POST /v1/fit/{companyId}/move-back`, needs `campaigns.launch`. */
  moveBackCompany: {
    input: {
      path: {
        companyId: string;
      };
      query?: {
        /** The persona whose fit is meant; the one last scored (or, to move back, last rejected) when left out. */
        personaId?: string;
      };
    };
    inputRequired: true;
    output: Schemas.FitScore;
    errorStatus: 401 | 403 | 404 | 409;
  };
  /** Pause a campaign: every enrolment waits where it is: `POST /v1/campaigns/{id}/pause`, needs `campaigns.launch`. */
  pauseCampaign: {
    input: {
      path: {
        id: string;
      };
    };
    inputRequired: true;
    output: Schemas.Campaign;
    errorStatus: 401 | 403 | 404 | 409 | 422;
  };
  /** Pause a mailbox's sends: `POST /v1/mailboxes/{id}/pause`, needs `mailboxes.connect`. */
  pauseMailboxSends: {
    input: {
      path: {
        id: string;
      };
    };
    inputRequired: true;
    output: Schemas.PausedMailbox;
    errorStatus: 401 | 403 | 404;
  };
  /** Pause or resume one agent, a person's agents, a type of task, or everything: `POST /v1/task-agents/pause`, needs `drafts.approve`. */
  pauseTaskAgents: {
    input: {
      body: Schemas.TaskPause;
    };
    inputRequired: true;
    output: Schemas.TaskPauses;
    errorStatus: 400 | 401 | 403 | 404;
  };
  /** Pick the intent of a thread's newest reply: `PUT /v1/threads/{id}/intent`, needs `threads.label`. */
  pickThreadIntent: {
    input: {
      path: {
        id: string;
      };
      body: Schemas.InboxIntentPick;
    };
    inputRequired: true;
    output: Schemas.InboxIntentAnswer;
    errorStatus: 400 | 401 | 403 | 404 | 409;
  };
  /** What an import would add and skip, with reasons; nothing is saved: `POST /v1/imports/preview`, needs `campaigns.launch`. */
  previewImport: {
    input: {
      body: Schemas.ImportInput;
    };
    inputRequired: true;
    output: Schemas.ImportPreview;
    errorStatus: 400 | 401 | 403 | 422;
  };
  /** Read what you may do in this workspace: `GET /v1/auth/access`, public. */
  readAccess: {
    input: Record<string, never>;
    inputRequired: false;
    output: Schemas.MemberAccess;
    errorStatus: 400 | 401 | 503;
  };
  /** Read the signed-in session: `GET /v1/auth/session`, public. */
  readSession: {
    input: Record<string, never>;
    inputRequired: false;
    output: Schemas.SessionAnswer;
    errorStatus: 401 | 503;
  };
  /** Receive a booking from Cal.com or Calendly: `POST /v1/webhooks/bookings/{workspaceId}/{connectionId}`, public. */
  receiveBooking: {
    input: {
      path: {
        workspaceId: string;
        connectionId: string;
      };
    };
    inputRequired: true;
    output: Schemas.BookingReceipt;
    errorStatus: 400 | 401 | 404;
  };
  /** Receive a signed BuildBase webhook: `POST /v1/webhooks/buildbase`, public. */
  receiveBuildBaseWebhook: {
    input: Record<string, never>;
    inputRequired: false;
    output: Schemas.WebhookReceipt;
    errorStatus: 400 | 401 | 503;
  };
  /** Receive a Gmail push from Pub/Sub: `POST /v1/webhooks/gmail/{account}/{providerAppId}`, public. */
  receiveGmailPush: {
    input: {
      path: {
        account: string;
        providerAppId: string;
      };
    };
    inputRequired: true;
    output: Schemas.GmailPushReceipt;
    errorStatus: 400 | 401 | 404 | 503;
  };
  /** Record that a person or company did what a goal wants, or ask to look for it: `POST /v1/wins`, needs `threads.label`. */
  recordWin: {
    input: {
      body: Schemas.WinInput;
    };
    inputRequired: true;
    output: Schemas.Win;
    errorStatus: 400 | 401 | 403 | 404 | 422;
  };
  /** Reject a contact's angle with a reason from the fixed list: `POST /v1/review/{contactId}/reject`, needs `drafts.approve`. */
  rejectAngle: {
    input: {
      path: {
        contactId: string;
      };
      body: Schemas.RejectAngleInput;
    };
    inputRequired: true;
    output: Schemas.ReviewDecision;
    errorStatus: 400 | 401 | 403 | 404 | 409;
  };
  /** Remove a commitment; reply drafts stop using it: `DELETE /v1/companies/{id}/account/commitments/{commitmentId}`, needs `threads.label`. */
  removeAccountCommitment: {
    input: {
      path: {
        id: string;
        commitmentId: string;
      };
    };
    inputRequired: true;
    output: Schemas.AccountCommitment;
    errorStatus: 401 | 403 | 404;
  };
  /** Remove a colleague someone named who is not a contact yet: `DELETE /v1/companies/{id}/account/introductions/{introducedBy}/{name}`, needs `threads.label`. */
  removeAccountIntroduction: {
    input: {
      path: {
        id: string;
        /** The contact who named them. */
        introducedBy: string;
        /** The name they gave, as `introductions` lists it; case and spaces do not matter. */
        name: string;
      };
    };
    inputRequired: true;
    output: Schemas.AccountIntroduction;
    errorStatus: 401 | 403 | 404;
  };
  /** Remove a note and its versions: `DELETE /v1/companies/{id}/account/notes/{noteId}`, needs `threads.label`. */
  removeAccountNote: {
    input: {
      path: {
        id: string;
        noteId: string;
      };
    };
    inputRequired: true;
    output: Schemas.AccountNote;
    errorStatus: 401 | 403 | 404;
  };
  /** Remove a relationship between two people at the company: `DELETE /v1/companies/{id}/account/relationships/{relationshipId}`, needs `threads.label`. */
  removeAccountRelationship: {
    input: {
      path: {
        id: string;
        relationshipId: string;
      };
    };
    inputRequired: true;
    output: Schemas.AccountRelationship;
    errorStatus: 401 | 403 | 404;
  };
  /** Remove an approved answer; reply drafts stop using it: `DELETE /v1/offers/{id}/answers/{number}`, needs `offers.update`. */
  removeApprovedAnswer: {
    input: {
      path: {
        id: string;
        number: number;
      };
    };
    inputRequired: true;
    output: Schemas.ApprovedAnswer;
    errorStatus: 401 | 403 | 404;
  };
  /** Remove a booking connection and its secrets: `DELETE /v1/booking-connections/{id}`, needs `settings.update`. */
  removeBookingConnection: {
    input: {
      path: {
        id: string;
      };
    };
    inputRequired: true;
    output: Schemas.RemovedBookingConnection;
    errorStatus: 401 | 403 | 404;
  };
  /** Remove the agent client; agents cannot sign in until one is saved again: `DELETE /v1/deployment/agent-client`, needs `instance_settings.update`, and a recent sign-in. */
  removeDeploymentAgentClient: {
    input: Record<string, never>;
    inputRequired: false;
    output: Schemas.Deployment;
    errorStatus: 401 | 403 | 409 | 503;
  };
  /** Take a domain off the do-not-contact list: `DELETE /v1/campaigns/do-not-contact/{domain}`, needs `campaigns.launch`. */
  removeDoNotContact: {
    input: {
      path: {
        domain: string;
      };
    };
    inputRequired: true;
    output: {
      removed: boolean;
    };
    errorStatus: 401 | 403;
  };
  /** Remove a mailbox you connected: `DELETE /v1/mailboxes/{id}`, needs `mailboxes.connect`, and a recent sign-in. */
  removeMailbox: {
    input: {
      path: {
        id: string;
      };
    };
    inputRequired: true;
    output: Schemas.RemovedMailbox;
    errorStatus: 401 | 403 | 404;
  };
  /** Remove one of your saved inbox views: `DELETE /v1/saved-views/{name}`, needs `threads.read_shared`. */
  removeSavedView: {
    input: {
      path: {
        name: string;
      };
    };
    inputRequired: true;
    output: {
      removed: boolean;
    };
    errorStatus: 400 | 401 | 403;
  };
  /** Remove a sending domain: `DELETE /v1/domains/{id}`, needs `settings.update`. */
  removeSendingDomain: {
    input: {
      path: {
        id: string;
      };
    };
    inputRequired: true;
    output: Schemas.RemovedSendingDomain;
    errorStatus: 401 | 403 | 404;
  };
  /** Remove a tracking domain and its custom hostname: `DELETE /v1/tracking-domains/{id}`, needs `settings.update`. */
  removeTrackingDomain: {
    input: {
      path: {
        id: string;
      };
    };
    inputRequired: true;
    output: Schemas.RemovedTrackingDomain;
    errorStatus: 401 | 403 | 404 | 409 | 422 | 502;
  };
  /** Remove a webhook endpoint, its secret and its delivery log: `DELETE /v1/webhook-endpoints/{id}`, needs `settings.update`. */
  removeWebhookEndpoint: {
    input: {
      path: {
        id: string;
      };
    };
    inputRequired: true;
    output: Schemas.RemovedWebhookEndpoint;
    errorStatus: 401 | 403 | 404;
  };
  /** Replay a dead letter: `POST /v1/dead-letters/{id}/replay`, needs `dead_letters.replay`. */
  replayDeadLetter: {
    input: {
      path: {
        /** `<event id>:<handler>`, as listed. */
        id: string;
      };
    };
    inputRequired: true;
    output: {
      deadLetter: Schemas.DeadLetter;
    };
    errorStatus: 400 | 401 | 403 | 404 | 409;
  };
  /** Send a delivery again now, with the same event id and body: `POST /v1/webhook-endpoints/{id}/deliveries/{deliveryId}/replay`, needs `settings.update`. */
  replayWebhookDelivery: {
    input: {
      path: {
        id: string;
        deliveryId: string;
      };
    };
    inputRequired: true;
    output: Schemas.WebhookDeliveryAnswer;
    errorStatus: 401 | 403 | 404 | 409;
  };
  /** Export every table of the workspace to zips in R2: `POST /v1/exports`, needs `data.export`, and a recent sign-in. */
  requestExport: {
    input: Record<string, never>;
    inputRequired: false;
    output: Schemas.DataExport;
    errorStatus: 401 | 403;
  };
  /** Re-read old account memory with today's rules: `POST /v1/companies/account-memory/reread`, needs `settings.update`. */
  rereadAccountMemory: {
    input: {
      body?: Schemas.AccountMemoryRereadInput;
    };
    inputRequired: false;
    output: Schemas.AccountMemoryReread;
    errorStatus: 400 | 401 | 403;
  };
  /** Research companies for the persona's current version, a few at a time: `POST /v1/personas/{id}/research`, needs `offers.update`. */
  researchCompanies: {
    input: {
      path: {
        id: string;
      };
      body?: Schemas.ResearchCompaniesInput;
    };
    inputRequired: true;
    output: Schemas.PersonaResearch;
    errorStatus: 400 | 401 | 403 | 404 | 409 | 422;
  };
  /** Restore an archived attribute, with the values it had: `POST /v1/attributes/{attributeId}/restore`, needs `settings.update`. */
  restoreAttribute: {
    input: {
      path: {
        /** The attribute's id, from the list. */
        attributeId: string;
      };
    };
    inputRequired: true;
    output: Schemas.Attribute;
    errorStatus: 401 | 403 | 404;
  };
  /** Restore an archived company to the lists: `POST /v1/companies/{id}/restore`, needs `campaigns.launch`. */
  restoreCompany: {
    input: {
      path: {
        id: string;
      };
    };
    inputRequired: true;
    output: Schemas.ArchiveState;
    errorStatus: 401 | 403 | 404;
  };
  /** Restore an archived goal: `POST /v1/goals/{goal}/restore`, needs `offers.update`. */
  restoreGoal: {
    input: {
      path: {
        /** The goal's key; a new one makes a new goal. */
        goal: string;
      };
    };
    inputRequired: true;
    output: Schemas.Goal;
    errorStatus: 401 | 403 | 404;
  };
  /** Restore an archived offer to the lists: `POST /v1/offers/{id}/restore`, needs `offers.update`. */
  restoreOffer: {
    input: {
      path: {
        id: string;
      };
    };
    inputRequired: true;
    output: Schemas.ArchiveState;
    errorStatus: 401 | 403 | 404;
  };
  /** Restore an archived persona to the lists: `POST /v1/personas/{id}/restore`, needs `offers.update`. */
  restorePersona: {
    input: {
      path: {
        id: string;
      };
    };
    inputRequired: true;
    output: Schemas.ArchiveState;
    errorStatus: 401 | 403 | 404;
  };
  /** Restore an archived sequence to the lists: `POST /v1/sequences/{id}/restore`, needs `campaigns.launch`. */
  restoreSequence: {
    input: {
      path: {
        id: string;
      };
    };
    inputRequired: true;
    output: Schemas.ArchiveState;
    errorStatus: 401 | 403 | 404;
  };
  /** Resume a paused campaign: every enrolment goes on from where it waited: `POST /v1/campaigns/{id}/resume`, needs `campaigns.launch`. */
  resumeCampaign: {
    input: {
      path: {
        id: string;
      };
    };
    inputRequired: true;
    output: Schemas.Campaign;
    errorStatus: 401 | 403 | 404 | 409 | 422;
  };
  /** Resume a paused mailbox: `POST /v1/mailboxes/{id}/resume`, needs `mailboxes.connect`. */
  resumeMailboxSends: {
    input: {
      path: {
        id: string;
      };
    };
    inputRequired: true;
    output: Schemas.ResumedMailbox;
    errorStatus: 401 | 403 | 404;
  };
  /** Revoke an API key; it stops working at once: `DELETE /v1/api-keys/{id}`, needs `settings.update`. */
  revokeApiKey: {
    input: {
      path: {
        id: string;
      };
    };
    inputRequired: true;
    output: Schemas.ApiKeyAnswer;
    errorStatus: 401 | 403 | 404;
  };
  /** Have the draft written again following your instruction: `POST /v1/drafts/{id}/rewrite`, needs `drafts.approve`. */
  rewriteDraft: {
    input: {
      path: {
        id: string;
      };
      body: Schemas.DraftRewrite;
    };
    inputRequired: true;
    output: Schemas.DraftAnswer;
    errorStatus: 400 | 401 | 403 | 404 | 409;
  };
  /** Test one setup section: `POST /v1/deployment/checks/{check}`, needs `instance_settings.read`. */
  runDeploymentCheck: {
    input: {
      path: {
        /** Which section to test. */
        check:
          | "vault"
          | "buildbase"
          | "api_token"
          | "app_origins"
          | "webhook_secret"
          | "tracking"
          | "billing"
          | "mcp";
      };
    };
    inputRequired: true;
    output: Schemas.DeploymentCheckResult;
    errorStatus: 401 | 403;
  };
  /** Import companies and people from a CSV or a domain list: `POST /v1/imports`, needs `campaigns.launch`. */
  runImport: {
    input: {
      headers?: {
        /** Optional. A key you choose (at most 255 characters) so a retried create is not made twice: the same key and body within 86400 seconds answer the first answer again, with `Idempotent-Replayed: true`. */
        "Idempotency-Key"?: string;
      };
      body: Schemas.ImportInput;
    };
    inputRequired: true;
    output: Schemas.Import;
    errorStatus: 400 | 401 | 403 | 409 | 422;
  };
  /** Change the checklist, or turn automatic approval on or off: `PUT /v1/auto-approval`, needs `settings.update`. */
  saveAutoApproval: {
    input: {
      body: Schemas.AutoApprovalChange;
    };
    inputRequired: true;
    output: Schemas.AutoApproval;
    errorStatus: 400 | 401 | 403 | 409;
  };
  /** Set a mailbox's own bounce limits: `PUT /v1/mailboxes/{id}/bounce-limits`, needs `settings.update`. */
  saveBounceLimits: {
    input: {
      path: {
        id: string;
      };
      body: Schemas.SaveBounceLimits;
    };
    inputRequired: true;
    output: Schemas.MailboxWithBounceLimits;
    errorStatus: 400 | 401 | 403 | 404 | 422;
  };
  /** Save BuildBase's webhook signing secret: `PUT /v1/webhooks/buildbase/secret`, needs `instance_settings.update`, and a recent sign-in. */
  saveBuildBaseWebhookSecret: {
    input: {
      body: Schemas.WebhookSecretBody;
    };
    inputRequired: true;
    output: Schemas.WebhookSecret;
    errorStatus: 400 | 401 | 403 | 503;
  };
  /** Save the Cloudflare API token that writes DNS records: `PUT /v1/domains/cloudflare-token`, needs `settings.update`, and a recent sign-in. */
  saveCloudflareToken: {
    input: {
      body: Schemas.CloudflareToken;
    };
    inputRequired: true;
    output: Schemas.CloudflareConnection;
    errorStatus: 401 | 403 | 422 | 502 | 503;
  };
  /** Save the BuildBase auth client AI agents sign in with: `PUT /v1/deployment/agent-client`, needs `instance_settings.update`, and a recent sign-in. */
  saveDeploymentAgentClient: {
    input: {
      body: Schemas.DeploymentAgentClient;
    };
    inputRequired: true;
    output: Schemas.Deployment;
    errorStatus: 400 | 401 | 403 | 409 | 422 | 503;
  };
  /** Test and change BuildBase's details after setup: `PUT /v1/deployment/buildbase`, needs `instance_settings.update`, and a recent sign-in. */
  saveDeploymentBuildBase: {
    input: {
      body: Schemas.DeploymentBuildBase;
    };
    inputRequired: true;
    output: Schemas.Deployment;
    errorStatus: 400 | 401 | 403 | 409 | 422 | 503;
  };
  /** Make a goal, or change the one with this key: `PUT /v1/goals/{goal}`, needs `offers.update`. */
  saveGoal: {
    input: {
      path: {
        /** The goal's key; a new one makes a new goal. */
        goal: string;
      };
      body: Schemas.GoalInput;
    };
    inputRequired: true;
    output: Schemas.Goal;
    errorStatus: 400 | 401 | 403 | 422;
  };
  /** Save a new version of an offer; earlier versions stay readable: `PUT /v1/offers/{id}`, needs `offers.update`. */
  saveOfferVersion: {
    input: {
      path: {
        id: string;
      };
      body: Schemas.OfferVersionInput;
    };
    inputRequired: true;
    output: Schemas.Offer;
    errorStatus: 400 | 401 | 403 | 404 | 409 | 422;
  };
  /** Save a new version of a persona; saved versions never change: `PUT /v1/personas/{id}`, needs `offers.update`. */
  savePersonaVersion: {
    input: {
      path: {
        id: string;
      };
      body: Schemas.PersonaVersionInput;
    };
    inputRequired: true;
    output: Schemas.Persona;
    errorStatus: 400 | 401 | 403 | 404 | 409 | 422;
  };
  /** Save an inbox view under a name, replacing one of the same name: `PUT /v1/saved-views/{name}`, needs `threads.read_shared`. */
  saveSavedView: {
    input: {
      path: {
        name: string;
      };
      body: {
        filters: Schemas.InboxViewFilters;
      };
    };
    inputRequired: true;
    output: {
      view: Schemas.InboxSavedView;
    };
    errorStatus: 400 | 401 | 403;
  };
  /** Save a mailbox's sender details: `PUT /v1/mailboxes/{id}/sender-details`, needs `mailboxes.connect`. */
  saveSenderDetails: {
    input: {
      path: {
        id: string;
      };
      body: Schemas.SaveSenderDetails;
    };
    inputRequired: true;
    output: Schemas.SenderDetails;
    errorStatus: 400 | 401 | 403 | 404;
  };
  /** Save a new version of a sequence; running enrolments keep theirs: `PUT /v1/sequences/{id}`, needs `campaigns.launch`. */
  saveSequenceVersion: {
    input: {
      path: {
        id: string;
      };
      body: Schemas.SequenceVersionInput;
    };
    inputRequired: true;
    output: Schemas.Sequence;
    errorStatus: 400 | 401 | 403 | 404 | 409;
  };
  /** Save the origins the app is served from: `PUT /v1/setup/app-origins`, public. */
  saveSetupAppOrigins: {
    input: {
      body: Schemas.SetupAppOriginsBody;
    };
    inputRequired: true;
    output: Schemas.SetupAnswer;
    errorStatus: 400 | 401 | 403 | 409 | 422;
  };
  /** Test and save BuildBase details: `POST /v1/setup/buildbase`, public. */
  saveSetupBuildBase: {
    input: {
      body: Schemas.SetupBuildBase;
    };
    inputRequired: true;
    output: Schemas.SetupAnswer;
    errorStatus: 400 | 401 | 403 | 409 | 422 | 503;
  };
  /** Save an email signature: `PUT /v1/mailboxes/signatures`, needs `mailboxes.connect`. */
  saveSignature: {
    input: {
      body: Schemas.SaveSignature;
    };
    inputRequired: true;
    output: Schemas.Signature;
    errorStatus: 400 | 401 | 403 | 404;
  };
  /** Connect the Cloudflare for SaaS zone that carries tracking domains: `PUT /v1/tracking-domains/setup`, needs `instance_settings.update`, and a recent sign-in. */
  saveTrackingDomainsSetup: {
    input: {
      body: Schemas.TrackingDomainsSetupChange;
    };
    inputRequired: true;
    output: Schemas.TrackingDomainsSetup;
    errorStatus: 400 | 401 | 403 | 422 | 502 | 503;
  };
  /** Find companies in the company list by kind, region, town, name and size: `GET /v1/company-directory/{country}/companies`, needs `resources.read`. */
  searchCompanyDirectory: {
    input: {
      path: {
        /** The country's two-letter code. */
        country: string;
      };
      query: {
        /** Kinds of business, by key; repeat it for several. */
        kind: string[];
        /** A region's code, as the country lists it. */
        region?: string;
        /** Part of the town's name. */
        town?: string;
        /** Part of the company's name or domain. */
        name?: string;
        /** How many people work there; repeat it for several. Companies whose size is not known are left out. */
        size?: (
          | "1-10"
          | "11-50"
          | "51-200"
          | "201-500"
          | "501-1000"
          | "1001-5000"
          | "5001-10000"
          | "10001+"
        )[];
        /** The `nextCursor` of the previous page. Keep the other fields as they were. */
        cursor?: string;
        /** Rows on the page. */
        limit?: number;
      };
    };
    inputRequired: true;
    output: Schemas.CompanyDirectoryResults;
    errorStatus: 401 | 403 | 404 | 422;
  };
  /** Search the threads of the mailboxes you may read: `GET /v1/search`, needs `threads.read_shared`. */
  searchThreads: {
    input: {
      query: {
        /** Words to find in subjects, people and message text; `from:`, `to:`, `mailbox:` (id or address) and `company:` (id or domain) filter. */
        q: string;
        /** My inbox (your mailboxes), Team (shared mailboxes) or All (everything you may see). */
        view?: "mine" | "team" | "all";
        /** Only this mailbox. */
        mailboxId?: string;
        /** `all`, `needs_reply`, `needs_review` (Needs a look) or one intent. */
        filter?:
          | "all"
          | "needs_reply"
          | "needs_review"
          | "interested"
          | "meeting_request"
          | "question"
          | "objection"
          | "not_now"
          | "not_interested"
          | "out_of_office"
          | "referral"
          | "wrong_person"
          | "unsubscribe"
          | "auto_reply"
          | "bounce";
        /** `me`: only the threads assigned to you (the counts leave this out). */
        assigned?: "me";
        /** The `next` of the previous page. `cursor` replaces it. */
        before?: string;
        /** The `nextCursor` of the previous page. Keep the other fields as they were. */
        cursor?: string;
        /** Rows on the page. */
        limit?: number;
        /** The order; a leading `-` reverses it, so `-createdAt` is newest first. */
        sort?: "lastActivityAt" | "-lastActivityAt";
        /** Only these fields of each item, separated by commas or repeated; `id` always comes too. All of them when left out. */
        fields?: (
          | "id"
          | "mailboxId"
          | "subject"
          | "participants"
          | "contactId"
          | "companyId"
          | "lastActivityAt"
          | "lastInboundAt"
          | "lastDirection"
          | "messageCount"
          | "intent"
          | "triageStatus"
          | "needsReply"
          | "assignedTo"
          | "reply"
        )[];
      };
    };
    inputRequired: true;
    output: Schemas.InboxThreadPage;
    errorStatus: 400 | 401 | 403;
  };
  /** Give the waiting emails of a stopped group back to the agents, to be written again: `POST /v1/email-groups/{id}/send-back`, needs `drafts.approve`. */
  sendBackEmailGroup: {
    input: {
      path: {
        id: string;
      };
      body: Schemas.SendBackEmailGroupInput;
    };
    inputRequired: true;
    output: Schemas.EmailGroup;
    errorStatus: 400 | 401 | 403 | 404 | 409;
  };
  /** Send a task's result, or save a part of it: `POST /v1/tasks/{taskId}/result`, needs `offers.update`. */
  sendTaskResult: {
    input: {
      path: {
        taskId: string;
      };
      body: Schemas.TaskResult;
    };
    inputRequired: true;
    output: Schemas.TaskOutcome;
    errorStatus: 400 | 401 | 403;
  };
  /** Email yourself a test from a mailbox: `POST /v1/mailboxes/{id}/test-email`, needs `mailboxes.connect`. */
  sendTestEmail: {
    input: {
      path: {
        id: string;
      };
      body: Schemas.SendTestEmail;
    };
    inputRequired: true;
    output: Schemas.TestEmailSent;
    errorStatus: 400 | 401 | 403 | 404 | 409;
  };
  /** Set one attribute of a company, contact or member; reply drafts and first emails read it: `PUT /v1/attributes/values/{target}/{entityId}/{attributeId}`, needs `threads.label`. */
  setAttributeValue: {
    input: {
      path: {
        /** What the attribute describes: a `company`, a `contact` (a person at a company) or a `member` (a person in this workspace, who sends). */
        target: "company" | "contact" | "member";
        /** The company (`co_…`), the contact (`ct_…`), or the member's user id; `me` for your own member attributes. */
        entityId: string;
        /** The attribute's id, from the list. */
        attributeId: string;
      };
      body: Schemas.AttributeValueInput;
    };
    inputRequired: true;
    output: Schemas.AttributeValue;
    errorStatus: 401 | 403 | 404 | 409 | 422;
  };
  /** Set whether a campaign's emails track opens and clicks, and links never tracked: `PUT /v1/tracking/controls/campaigns/{campaignId}`, needs `campaigns.launch`. */
  setCampaignTracking: {
    input: {
      path: {
        campaignId: string;
      };
      body: Schemas.TrackingControlChange;
    };
    inputRequired: true;
    output: Schemas.TrackingControlAnswer;
    errorStatus: 400 | 401 | 403 | 404;
  };
  /** Set whether one step of a sequence tracks opens and clicks, and links never tracked: `PUT /v1/tracking/controls/sequences/{sequenceId}/steps/{position}`, needs `campaigns.launch`. */
  setStepTracking: {
    input: {
      path: {
        sequenceId: string;
        position: number;
      };
      body: Schemas.TrackingControlChange;
    };
    inputRequired: true;
    output: Schemas.TrackingControlAnswer;
    errorStatus: 400 | 401 | 403 | 404;
  };
  /** Mark a stuck message sent or failed; it is never sent again automatically: `POST /v1/sends/{id}/settle`, needs `campaigns.launch`. */
  settleStuckSend: {
    input: {
      path: {
        id: string;
      };
      body: Schemas.StuckSendSettle;
    };
    inputRequired: true;
    output: Schemas.StuckSend;
    errorStatus: 400 | 401 | 403 | 404 | 409;
  };
  /** Sign out: `POST /v1/auth/signout`, public. */
  signOut: {
    input: Record<string, never>;
    inputRequired: false;
    output: Schemas.SignOutAnswer;
    errorStatus: 503;
  };
  /** Research a sample of the workspace's companies for the persona's current version: `POST /v1/personas/{id}/calibration`, needs `offers.update`. */
  startCalibration: {
    input: {
      path: {
        id: string;
      };
    };
    inputRequired: true;
    output: Schemas.Calibration;
    errorStatus: 401 | 403 | 404 | 409 | 422 | 503;
  };
  /** Group a campaign's waiting first emails, to approve them by reading a sample: `POST /v1/email-groups`, needs `drafts.approve`. */
  startEmailGroup: {
    input: {
      body: Schemas.StartEmailGroupInput;
    };
    inputRequired: true;
    output: Schemas.EmailGroup;
    errorStatus: 400 | 401 | 403 | 404 | 409 | 422;
  };
  /** Copy a persona template into the workspace as your own personal persona: `POST /v1/template-library/personas/{id}/start`, needs `offers.update`. */
  startLibraryPersona: {
    input: {
      path: {
        /** The template's BuildBase record id, or a starter template's (CR-163). */
        id: string;
      };
      body: Schemas.StartPersonaTemplateInput;
    };
    inputRequired: true;
    output: Schemas.Persona;
    errorStatus: 400 | 401 | 403 | 404 | 422 | 503;
  };
  /** Copy a sequence template into the workspace as a new sequence of yours: `POST /v1/template-library/sequences/{id}/start`, needs `campaigns.launch`. */
  startLibrarySequence: {
    input: {
      path: {
        /** The template's BuildBase record id, or a starter template's (CR-163). */
        id: string;
      };
      body: Schemas.StartSequenceTemplateInput;
    };
    inputRequired: true;
    output: Schemas.Sequence;
    errorStatus: 400 | 401 | 403 | 404 | 422 | 503;
  };
  /** Start connecting a Google mailbox: `POST /v1/mailboxes/oauth/start`, needs `mailboxes.connect`. */
  startMailboxOAuth: {
    input: {
      body: Schemas.StartMailboxOAuth;
    };
    inputRequired: true;
    output: Schemas.MailboxAuthorization;
    errorStatus: 400 | 401 | 403 | 404 | 422 | 503;
  };
  /** Test whether a mailbox's email reaches the inbox: `POST /v1/mailboxes/{id}/placement-tests`, needs `mailboxes.connect`. */
  startPlacementTest: {
    input: {
      path: {
        id: string;
      };
      body: Schemas.StartPlacementTest;
    };
    inputRequired: true;
    output: Schemas.PlacementTest;
    errorStatus: 400 | 401 | 403 | 404 | 409 | 422 | 502;
  };
  /** Start a reply draft in a thread that has none; it waits for approval: `POST /v1/threads/{id}/draft`, needs `drafts.approve`. */
  startThreadDraft: {
    input: {
      path: {
        id: string;
      };
      body: Schemas.DraftStart;
    };
    inputRequired: true;
    output: Schemas.DraftAnswer;
    errorStatus: 400 | 401 | 403 | 404 | 409;
  };
  /** Stop a group being read; what was approved stays approved: `POST /v1/email-groups/{id}/stop`, needs `drafts.approve`. */
  stopEmailGroup: {
    input: {
      path: {
        id: string;
      };
      body: Schemas.StopEmailGroupInput;
    };
    inputRequired: true;
    output: Schemas.EmailGroup;
    errorStatus: 400 | 401 | 403 | 404 | 409;
  };
  /** Stop an enrolment: no further step is sent: `POST /v1/enrollments/{id}/stop`, needs `campaigns.launch`. */
  stopEnrollment: {
    input: {
      path: {
        id: string;
      };
    };
    inputRequired: true;
    output: Schemas.Enrolment;
    errorStatus: 401 | 403 | 404;
  };
  /** Stop researching the persona's companies; runs already going finish: `POST /v1/personas/{id}/research/stop`, needs `offers.update`. */
  stopPersonaResearch: {
    input: {
      path: {
        id: string;
      };
    };
    inputRequired: true;
    output: Schemas.PersonaResearch;
    errorStatus: 401 | 403 | 404;
  };
  /** Never email one address again, in every workspace; this cannot be undone: `POST /v1/campaigns/do-not-contact/addresses`, needs `campaigns.launch`. */
  suppressPerson: {
    input: {
      body: Schemas.DoNotContactPerson;
    };
    inputRequired: true;
    output: {
      suppressed: true;
    };
    errorStatus: 400 | 401 | 403;
  };
  /** Read a mailbox for new mail now: `POST /v1/mailboxes/{id}/sync`, needs `mailboxes.connect`. */
  syncMailbox: {
    input: {
      path: {
        id: string;
      };
    };
    inputRequired: true;
    output: Schemas.SyncedMailbox;
    errorStatus: 401 | 403 | 404 | 409;
  };
  /** Turn automatic approval off and take back what has not been sent: `POST /v1/auto-approval/take-back`, needs `settings.update`. */
  takeBackAutoApprovals: {
    input: {
      body: Schemas.AutoApprovalStop;
    };
    inputRequired: true;
    output: Schemas.AutoApproval;
    errorStatus: 400 | 401 | 403 | 409;
  };
  /** Take the next task, with everything needed to do it: `POST /v1/tasks/next`, needs `offers.update`. */
  takeNextTask: {
    input: {
      body: Schemas.NextTask;
    };
    inputRequired: true;
    output: Schemas.TaskOutcome;
    errorStatus: 400 | 401 | 403;
  };
  /** Send a signed `webhook.test` delivery to the endpoint now: `POST /v1/webhook-endpoints/{id}/test`, needs `settings.update`. */
  testWebhookEndpoint: {
    input: {
      path: {
        id: string;
      };
    };
    inputRequired: true;
    output: Schemas.WebhookDeliveryAnswer;
    errorStatus: 401 | 403 | 404 | 409;
  };
  /** Give a departed member's items to another member: `POST /v1/ownership/transfers`, needs `ownership.manage`, and a recent sign-in. */
  transferItems: {
    input: {
      body: {
        /** The member who left. */
        fromUserId: string;
        /** The member who receives their items. */
        toUserId: string;
      };
    };
    inputRequired: true;
    output: {
      fromUserId: string;
      toUserId: string;
      items: Schemas.OwnedResource[];
    };
    errorStatus: 400 | 401 | 403 | 404 | 422;
  };
  /** Try words and addresses on the newest researched companies, with what matched: `POST /v1/site-signals/try`, needs `offers.update`. */
  trySiteSignal: {
    input: {
      body: Schemas.OwnSiteSignalTerms;
    };
    inputRequired: true;
    output: Schemas.OwnSiteSignalTry;
    errorStatus: 400 | 401 | 403 | 422;
  };
  /** Undo a draft's approval while its undo window is open: `POST /v1/drafts/{id}/undo`, needs `drafts.approve`. */
  undoDraftApproval: {
    input: {
      path: {
        id: string;
      };
    };
    inputRequired: true;
    output: Schemas.DraftAnswer;
    errorStatus: 400 | 401 | 403 | 404 | 409;
  };
  /** Take back the approvals of a group whose emails are not sent yet: `POST /v1/email-groups/{id}/undo`, needs `drafts.approve`. */
  undoEmailGroup: {
    input: {
      path: {
        id: string;
      };
    };
    inputRequired: true;
    output: Schemas.EmailGroup;
    errorStatus: 400 | 401 | 403 | 404 | 409;
  };
  /** Archive the companies an import added: `POST /v1/imports/{id}/undo`, needs `campaigns.launch`. */
  undoImport: {
    input: {
      path: {
        id: string;
      };
    };
    inputRequired: true;
    output: Schemas.UndoneImport;
    errorStatus: 401 | 403 | 404 | 409;
  };
  /** Undo your own rejection of a contact's angle, within 30 seconds: `POST /v1/review/{contactId}/reject/undo`, needs `drafts.approve`. */
  undoRejection: {
    input: {
      path: {
        contactId: string;
      };
      body: Schemas.UndoRejectionInput;
    };
    inputRequired: true;
    output: Schemas.UndoneRejection;
    errorStatus: 400 | 401 | 403 | 404 | 409;
  };
  /** Take a win back, or stop looking for it: `POST /v1/wins/{winId}/undo`, needs `threads.label`. */
  undoWin: {
    input: {
      path: {
        winId: string;
      };
    };
    inputRequired: true;
    output: Schemas.Win;
    errorStatus: 401 | 403 | 404;
  };
  /** Correct a commitment: its kind, text, person or date: `PATCH /v1/companies/{id}/account/commitments/{commitmentId}`, needs `threads.label`. */
  updateAccountCommitment: {
    input: {
      path: {
        id: string;
        commitmentId: string;
      };
      body: Schemas.AccountCommitmentChange;
    };
    inputRequired: true;
    output: Schemas.AccountCommitment;
    errorStatus: 400 | 401 | 403 | 404 | 422;
  };
  /** Save a new version of a note; earlier versions are kept: `PATCH /v1/companies/{id}/account/notes/{noteId}`, needs `threads.label`. */
  updateAccountNote: {
    input: {
      path: {
        id: string;
        noteId: string;
      };
      body: Schemas.AccountNoteChange;
    };
    inputRequired: true;
    output: Schemas.AccountNote;
    errorStatus: 400 | 401 | 403 | 404 | 409;
  };
  /** Change an attribute's key, title, meaning or choices: `PATCH /v1/attributes/{attributeId}`, needs `settings.update`. */
  updateAttribute: {
    input: {
      path: {
        /** The attribute's id, from the list. */
        attributeId: string;
      };
      body: Schemas.AttributeChange;
    };
    inputRequired: true;
    output: Schemas.Attribute;
    errorStatus: 400 | 401 | 403 | 404 | 409 | 422;
  };
  /** Change a campaign: name, offer, persona version, pool, A/B subjects or footer: `PUT /v1/campaigns/{id}`, needs `campaigns.launch`. */
  updateCampaign: {
    input: {
      path: {
        id: string;
      };
      body: Schemas.CampaignChanges;
    };
    inputRequired: true;
    output: Schemas.Campaign;
    errorStatus: 400 | 401 | 403 | 404 | 409;
  };
  /** Change a contact's name, title, address or time zone: `PATCH /v1/contacts/{id}`, needs `campaigns.launch`. */
  updateContact: {
    input: {
      path: {
        id: string;
      };
      body: Schemas.EditContact;
    };
    inputRequired: true;
    output: Schemas.EditedContact;
    errorStatus: 400 | 401 | 403 | 404 | 409 | 422;
  };
  /** Edit, disable or enable an instance provider app: `PATCH /v1/provider-apps/instance/{id}`, needs `instance_settings.update`, and a recent sign-in. */
  updateInstanceProviderApp: {
    input: {
      path: {
        id: string;
      };
      body: Schemas.ProviderAppChanges;
    };
    inputRequired: true;
    output: Schemas.ProviderAppAnswer;
    errorStatus: 400 | 401 | 403 | 404 | 409 | 503;
  };
  /** Change a settings section's instance value: `PUT /v1/settings/{section}/instance`, needs `instance_settings.update`. */
  updateInstanceSetting: {
    input: {
      path: {
        /** The settings section. A workspace's sections: `agent_work`, `company_details`, `compliance_footer`, `contact_finding`, `private_mailboxes`, `reply_voice`, `send_window`, `sending`, `sending_domains`, `sending_pause`, `tracking`. */
        section: string;
      };
      body: Schemas.SettingChange;
    };
    inputRequired: true;
    output: Schemas.SettingAnswer;
    errorStatus: 400 | 401 | 403 | 404 | 409;
  };
  /** Edit, disable or enable one of this workspace's provider apps: `PATCH /v1/provider-apps/{id}`, needs `settings.update`, and a recent sign-in. */
  updateProviderApp: {
    input: {
      path: {
        id: string;
      };
      body: Schemas.ProviderAppChanges;
    };
    inputRequired: true;
    output: Schemas.ProviderAppAnswer;
    errorStatus: 400 | 401 | 403 | 404 | 409 | 503;
  };
  /** Name the DKIM selector to check, then check again: `PATCH /v1/domains/{id}`, needs `settings.update`. */
  updateSendingDomain: {
    input: {
      path: {
        id: string;
      };
      body: Schemas.SendingDomainChanges;
    };
    inputRequired: true;
    output: Schemas.SendingDomainAnswer;
    errorStatus: 400 | 401 | 403 | 404;
  };
  /** Change a settings section for this workspace: `PUT /v1/settings/{section}`, needs `settings.update`. */
  updateSetting: {
    input: {
      path: {
        /** The settings section. A workspace's sections: `agent_work`, `company_details`, `compliance_footer`, `contact_finding`, `private_mailboxes`, `reply_voice`, `send_window`, `sending`, `sending_domains`, `sending_pause`, `tracking`. */
        section: string;
      };
      body: Schemas.SettingChange;
    };
    inputRequired: true;
    output: Schemas.SettingAnswer;
    errorStatus: 400 | 401 | 403 | 404 | 409 | 422;
  };
  /** Change a site signal's name, what it looks for, or whether first emails may cite it: `PATCH /v1/site-signals/{signalId}`, needs `offers.update`. */
  updateSiteSignal: {
    input: {
      path: {
        /** The id of a site signal the workspace defined, from the list. */
        signalId: string;
      };
      body: Schemas.OwnSiteSignalChange;
    };
    inputRequired: true;
    output: Schemas.OwnSiteSignal;
    errorStatus: 400 | 401 | 403 | 404 | 409 | 422;
  };
  /** Change where the tracking domain's root path redirects: `PATCH /v1/tracking-domains/{id}`, needs `settings.update`. */
  updateTrackingDomain: {
    input: {
      path: {
        id: string;
      };
      body: Schemas.TrackingDomainChanges;
    };
    inputRequired: true;
    output: Schemas.TrackingDomainAnswer;
    errorStatus: 400 | 401 | 403 | 404;
  };
  /** Change a webhook endpoint, or turn it off or on: `PATCH /v1/webhook-endpoints/{id}`, needs `settings.update`. */
  updateWebhookEndpoint: {
    input: {
      path: {
        id: string;
      };
      body: Schemas.WebhookEndpointChanges;
    };
    inputRequired: true;
    output: Schemas.WebhookEndpointAnswer;
    errorStatus: 400 | 401 | 403 | 404;
  };
  /** Check the setup code and read where setup stands: `POST /v1/setup/verify`, public. */
  verifySetup: {
    input: {
      body: Schemas.SetupVerify;
    };
    inputRequired: true;
    output: Schemas.SetupAnswer;
    errorStatus: 400 | 401 | 403 | 503;
  };
  /** Finish a hosted sign-in: `POST /v1/auth/verify`, public. */
  verifySignIn: {
    input: {
      body: Schemas.AuthVerify;
    };
    inputRequired: true;
    output: Schemas.SessionAnswer;
    errorStatus: 400 | 401 | 503;
  };
  /** Write first emails for people added after their company's research: `POST /v1/personas/{id}/new-people/first-emails`, needs `offers.update`. */
  writeFirstEmails: {
    input: {
      path: {
        id: string;
      };
      body?: Schemas.FirstEmailsInput;
    };
    inputRequired: true;
    output: Schemas.FirstEmailsRequested;
    errorStatus: 400 | 401 | 403 | 404 | 409 | 422;
  };
  /** Write a domain's missing SPF and DMARC records through Cloudflare: `POST /v1/domains/{id}/records`, needs `settings.update`. */
  writeSendingDomainRecords: {
    input: {
      path: {
        id: string;
      };
      body: Schemas.DnsRecordWrite;
    };
    inputRequired: true;
    output: Schemas.DnsRecordsWritten;
    errorStatus: 401 | 403 | 404 | 409 | 422 | 502;
  };
}

export type OperationId = keyof Operations;

/** The runtime table the client sends from. */
export const operations = {
  addAccountCommitment: {
    method: "POST",
    path: "/v1/companies/{id}/account/commitments",
    pathParams: ["id"],
    queryParams: [],
    headerParams: [],
    body: true,
    successStatus: 201,
    permission: "threads.label",
    recentSignIn: false,
  },
  addAccountNote: {
    method: "POST",
    path: "/v1/companies/{id}/account/notes",
    pathParams: ["id"],
    queryParams: [],
    headerParams: [],
    body: true,
    successStatus: 201,
    permission: "threads.label",
    recentSignIn: false,
  },
  addAccountRelationship: {
    method: "POST",
    path: "/v1/companies/{id}/account/relationships",
    pathParams: ["id"],
    queryParams: [],
    headerParams: [],
    body: true,
    successStatus: 201,
    permission: "threads.label",
    recentSignIn: false,
  },
  addApprovedAnswer: {
    method: "POST",
    path: "/v1/offers/{id}/answers",
    pathParams: ["id"],
    queryParams: [],
    headerParams: [],
    body: true,
    successStatus: 201,
    permission: "offers.update",
    recentSignIn: false,
  },
  addBookingConnection: {
    method: "POST",
    path: "/v1/booking-connections",
    pathParams: [],
    queryParams: [],
    headerParams: [],
    body: true,
    successStatus: 201,
    permission: "settings.update",
    recentSignIn: true,
  },
  addInstanceProviderApp: {
    method: "POST",
    path: "/v1/provider-apps/instance",
    pathParams: [],
    queryParams: [],
    headerParams: [],
    body: true,
    successStatus: 201,
    permission: "instance_settings.update",
    recentSignIn: true,
  },
  addProviderApp: {
    method: "POST",
    path: "/v1/provider-apps",
    pathParams: [],
    queryParams: [],
    headerParams: [],
    body: true,
    successStatus: 201,
    permission: "settings.update",
    recentSignIn: true,
  },
  addSendingDomain: {
    method: "POST",
    path: "/v1/domains",
    pathParams: [],
    queryParams: [],
    headerParams: [],
    body: true,
    successStatus: 201,
    permission: "settings.update",
    recentSignIn: false,
  },
  addTrackingDomain: {
    method: "POST",
    path: "/v1/tracking-domains",
    pathParams: [],
    queryParams: [],
    headerParams: [],
    body: true,
    successStatus: 201,
    permission: "settings.update",
    recentSignIn: false,
  },
  addWebhookEndpoint: {
    method: "POST",
    path: "/v1/webhook-endpoints",
    pathParams: [],
    queryParams: [],
    headerParams: [],
    body: true,
    successStatus: 201,
    permission: "settings.update",
    recentSignIn: true,
  },
  applyPersonaProposal: {
    method: "POST",
    path: "/v1/personas/{id}/proposals/apply",
    pathParams: ["id"],
    queryParams: [],
    headerParams: [],
    body: true,
    successStatus: 200,
    permission: "offers.update",
    recentSignIn: false,
  },
  approveAngle: {
    method: "POST",
    path: "/v1/review/{contactId}/approve",
    pathParams: ["contactId"],
    queryParams: [],
    headerParams: [],
    body: true,
    successStatus: 200,
    permission: "drafts.approve",
    recentSignIn: false,
  },
  approveDraft: {
    method: "POST",
    path: "/v1/drafts/{id}/approve",
    pathParams: ["id"],
    queryParams: [],
    headerParams: [],
    body: true,
    successStatus: 200,
    permission: "drafts.approve",
    recentSignIn: false,
  },
  approveEmailGroup: {
    method: "POST",
    path: "/v1/email-groups/{id}/approve",
    pathParams: ["id"],
    queryParams: [],
    headerParams: [],
    body: true,
    successStatus: 202,
    permission: "drafts.approve",
    recentSignIn: false,
  },
  archiveAttribute: {
    method: "POST",
    path: "/v1/attributes/{attributeId}/archive",
    pathParams: ["attributeId"],
    queryParams: [],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "settings.update",
    recentSignIn: false,
  },
  archiveCampaign: {
    method: "POST",
    path: "/v1/campaigns/{id}/archive",
    pathParams: ["id"],
    queryParams: [],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "campaigns.launch",
    recentSignIn: false,
  },
  archiveCompany: {
    method: "POST",
    path: "/v1/companies/{id}/archive",
    pathParams: ["id"],
    queryParams: [],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "campaigns.launch",
    recentSignIn: false,
  },
  archiveGoal: {
    method: "POST",
    path: "/v1/goals/{goal}/archive",
    pathParams: ["goal"],
    queryParams: [],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "offers.update",
    recentSignIn: false,
  },
  archiveOffer: {
    method: "POST",
    path: "/v1/offers/{id}/archive",
    pathParams: ["id"],
    queryParams: [],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "offers.update",
    recentSignIn: false,
  },
  archivePersona: {
    method: "POST",
    path: "/v1/personas/{id}/archive",
    pathParams: ["id"],
    queryParams: [],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "offers.update",
    recentSignIn: false,
  },
  archiveSequence: {
    method: "POST",
    path: "/v1/sequences/{id}/archive",
    pathParams: ["id"],
    queryParams: [],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "campaigns.launch",
    recentSignIn: false,
  },
  archiveSiteSignal: {
    method: "POST",
    path: "/v1/site-signals/{signalId}/archive",
    pathParams: ["signalId"],
    queryParams: [],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "offers.update",
    recentSignIn: false,
  },
  assignThread: {
    method: "PUT",
    path: "/v1/threads/{id}/assignee",
    pathParams: ["id"],
    queryParams: [],
    headerParams: [],
    body: true,
    successStatus: 200,
    permission: "mailboxes.send_shared",
    recentSignIn: false,
  },
  backfillProvisioning: {
    method: "POST",
    path: "/v1/provisioning/backfill",
    pathParams: [],
    queryParams: [],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "instance_settings.update",
    recentSignIn: true,
  },
  changeResourceScope: {
    method: "PUT",
    path: "/v1/resources/{type}/{id}/scope",
    pathParams: ["type", "id"],
    queryParams: [],
    headerParams: [],
    body: true,
    successStatus: 200,
    permission: "resources.share",
    recentSignIn: false,
  },
  changeTaskRule: {
    method: "PATCH",
    path: "/v1/task-rules/{ruleId}",
    pathParams: ["ruleId"],
    queryParams: [],
    headerParams: [],
    body: true,
    successStatus: 200,
    permission: "offers.update",
    recentSignIn: false,
  },
  changeTaskType: {
    method: "PATCH",
    path: "/v1/task-types/{typeId}",
    pathParams: ["typeId"],
    queryParams: [],
    headerParams: [],
    body: true,
    successStatus: 200,
    permission: "offers.update",
    recentSignIn: false,
  },
  checkSendingDomain: {
    method: "POST",
    path: "/v1/domains/{id}/check",
    pathParams: ["id"],
    queryParams: [],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "settings.update",
    recentSignIn: false,
  },
  checkSiteSignal: {
    method: "POST",
    path: "/v1/site-signals/{signalId}/check",
    pathParams: ["signalId"],
    queryParams: [],
    headerParams: [],
    body: true,
    successStatus: 200,
    permission: "offers.update",
    recentSignIn: false,
  },
  checkTrackingDomain: {
    method: "POST",
    path: "/v1/tracking-domains/{id}/check",
    pathParams: ["id"],
    queryParams: [],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "settings.update",
    recentSignIn: false,
  },
  clearAttributeValue: {
    method: "DELETE",
    path: "/v1/attributes/values/{target}/{entityId}/{attributeId}",
    pathParams: ["target", "entityId", "attributeId"],
    queryParams: [],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "threads.label",
    recentSignIn: false,
  },
  confirmAccountSuggestion: {
    method: "POST",
    path: "/v1/companies/{id}/account/suggestions/{suggestionId}/confirm",
    pathParams: ["id", "suggestionId"],
    queryParams: [],
    headerParams: [],
    body: true,
    successStatus: 200,
    permission: "threads.label",
    recentSignIn: false,
  },
  connectSmtpMailbox: {
    method: "POST",
    path: "/v1/mailboxes/smtp",
    pathParams: [],
    queryParams: [],
    headerParams: [],
    body: true,
    successStatus: 201,
    permission: "mailboxes.connect",
    recentSignIn: true,
  },
  countCampaignEnrollments: {
    method: "GET",
    path: "/v1/campaigns/{id}/enrollments/counts",
    pathParams: ["id"],
    queryParams: [],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "resources.read",
    recentSignIn: false,
  },
  countPlaces: {
    method: "GET",
    path: "/v1/places/counts",
    pathParams: [],
    queryParams: [],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "resources.read",
    recentSignIn: false,
  },
  countTasks: {
    method: "GET",
    path: "/v1/tasks/summary",
    pathParams: [],
    queryParams: [],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "resources.read",
    recentSignIn: false,
  },
  countThreads: {
    method: "GET",
    path: "/v1/threads/counts",
    pathParams: [],
    queryParams: ["view", "mailboxId"],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "threads.read_shared",
    recentSignIn: false,
  },
  createApiKey: {
    method: "POST",
    path: "/v1/api-keys",
    pathParams: [],
    queryParams: [],
    headerParams: [],
    body: true,
    successStatus: 201,
    permission: "settings.update",
    recentSignIn: true,
  },
  createAttribute: {
    method: "POST",
    path: "/v1/attributes",
    pathParams: [],
    queryParams: [],
    headerParams: [],
    body: true,
    successStatus: 201,
    permission: "settings.update",
    recentSignIn: false,
  },
  createCampaign: {
    method: "POST",
    path: "/v1/campaigns",
    pathParams: [],
    queryParams: [],
    headerParams: ["Idempotency-Key"],
    body: true,
    successStatus: 201,
    permission: "campaigns.launch",
    recentSignIn: false,
  },
  createOffer: {
    method: "POST",
    path: "/v1/offers",
    pathParams: [],
    queryParams: [],
    headerParams: ["Idempotency-Key"],
    body: true,
    successStatus: 201,
    permission: "offers.update",
    recentSignIn: false,
  },
  createPersona: {
    method: "POST",
    path: "/v1/personas",
    pathParams: [],
    queryParams: [],
    headerParams: ["Idempotency-Key"],
    body: true,
    successStatus: 201,
    permission: "offers.update",
    recentSignIn: false,
  },
  createSequence: {
    method: "POST",
    path: "/v1/sequences",
    pathParams: [],
    queryParams: [],
    headerParams: ["Idempotency-Key"],
    body: true,
    successStatus: 201,
    permission: "campaigns.launch",
    recentSignIn: false,
  },
  createSiteSignal: {
    method: "POST",
    path: "/v1/site-signals",
    pathParams: [],
    queryParams: [],
    headerParams: ["Idempotency-Key"],
    body: true,
    successStatus: 201,
    permission: "offers.update",
    recentSignIn: false,
  },
  createTask: {
    method: "POST",
    path: "/v1/tasks",
    pathParams: [],
    queryParams: [],
    headerParams: ["Idempotency-Key"],
    body: true,
    successStatus: 200,
    permission: "offers.update",
    recentSignIn: false,
  },
  createTaskRule: {
    method: "POST",
    path: "/v1/task-rules",
    pathParams: [],
    queryParams: [],
    headerParams: ["Idempotency-Key"],
    body: true,
    successStatus: 201,
    permission: "offers.update",
    recentSignIn: false,
  },
  createTaskType: {
    method: "POST",
    path: "/v1/task-types",
    pathParams: [],
    queryParams: [],
    headerParams: ["Idempotency-Key"],
    body: true,
    successStatus: 201,
    permission: "offers.update",
    recentSignIn: false,
  },
  decideTask: {
    method: "POST",
    path: "/v1/tasks/{taskId}/decision",
    pathParams: ["taskId"],
    queryParams: [],
    headerParams: [],
    body: true,
    successStatus: 200,
    permission: "drafts.approve",
    recentSignIn: false,
  },
  deletePerson: {
    method: "POST",
    path: "/v1/people/delete",
    pathParams: [],
    queryParams: [],
    headerParams: [],
    body: true,
    successStatus: 200,
    permission: "data.export",
    recentSignIn: true,
  },
  discardDraft: {
    method: "POST",
    path: "/v1/drafts/{id}/discard",
    pathParams: ["id"],
    queryParams: [],
    headerParams: [],
    body: true,
    successStatus: 200,
    permission: "drafts.approve",
    recentSignIn: false,
  },
  dismissAccountSuggestion: {
    method: "POST",
    path: "/v1/companies/{id}/account/suggestions/{suggestionId}/dismiss",
    pathParams: ["id", "suggestionId"],
    queryParams: [],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "threads.label",
    recentSignIn: false,
  },
  dismissDeadLetter: {
    method: "DELETE",
    path: "/v1/dead-letters/{id}",
    pathParams: ["id"],
    queryParams: [],
    headerParams: [],
    body: false,
    successStatus: 204,
    permission: "dead_letters.replay",
    recentSignIn: false,
  },
  dismissPersonaProposal: {
    method: "POST",
    path: "/v1/personas/{id}/proposals/dismiss",
    pathParams: ["id"],
    queryParams: [],
    headerParams: [],
    body: true,
    successStatus: 200,
    permission: "offers.update",
    recentSignIn: false,
  },
  downloadExport: {
    method: "GET",
    path: "/v1/exports/{id}/file",
    pathParams: ["id"],
    queryParams: ["file"],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "data.export",
    recentSignIn: true,
  },
  editDraft: {
    method: "PUT",
    path: "/v1/drafts/{id}/body",
    pathParams: ["id"],
    queryParams: [],
    headerParams: [],
    body: true,
    successStatus: 200,
    permission: "drafts.approve",
    recentSignIn: false,
  },
  editFirstEmail: {
    method: "PUT",
    path: "/v1/review/{contactId}/email",
    pathParams: ["contactId"],
    queryParams: [],
    headerParams: [],
    body: true,
    successStatus: 200,
    permission: "drafts.approve",
    recentSignIn: false,
  },
  editTask: {
    method: "PATCH",
    path: "/v1/tasks/{taskId}",
    pathParams: ["taskId"],
    queryParams: [],
    headerParams: [],
    body: true,
    successStatus: 200,
    permission: "offers.update",
    recentSignIn: false,
  },
  enrolContact: {
    method: "POST",
    path: "/v1/sequences/{id}/enrollments",
    pathParams: ["id"],
    queryParams: [],
    headerParams: ["Idempotency-Key"],
    body: true,
    successStatus: 201,
    permission: "campaigns.launch",
    recentSignIn: false,
  },
  estimateSending: {
    method: "GET",
    path: "/v1/send-queue/estimate",
    pathParams: [],
    queryParams: ["campaignId", "count", "timeZone"],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "resources.read",
    recentSignIn: false,
  },
  finishTask: {
    method: "POST",
    path: "/v1/tasks/{taskId}/finish",
    pathParams: ["taskId"],
    queryParams: [],
    headerParams: [],
    body: true,
    successStatus: 200,
    permission: "drafts.approve",
    recentSignIn: false,
  },
  forgetCloudflareToken: {
    method: "DELETE",
    path: "/v1/domains/cloudflare-token",
    pathParams: [],
    queryParams: [],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "settings.update",
    recentSignIn: true,
  },
  forgetTrackingDomainsSetup: {
    method: "DELETE",
    path: "/v1/tracking-domains/setup",
    pathParams: [],
    queryParams: [],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "instance_settings.update",
    recentSignIn: true,
  },
  getAccount: {
    method: "GET",
    path: "/v1/companies/{id}/account",
    pathParams: ["id"],
    queryParams: [],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "resources.read",
    recentSignIn: false,
  },
  getAgentConnection: {
    method: "GET",
    path: "/v1/mcp/connection",
    pathParams: [],
    queryParams: [],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "resources.read",
    recentSignIn: false,
  },
  getAttributeValues: {
    method: "GET",
    path: "/v1/attributes/values/{target}/{entityId}",
    pathParams: ["target", "entityId"],
    queryParams: [],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "resources.read",
    recentSignIn: false,
  },
  getAutoApproval: {
    method: "GET",
    path: "/v1/auto-approval",
    pathParams: [],
    queryParams: [],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "resources.read",
    recentSignIn: false,
  },
  getCalibration: {
    method: "GET",
    path: "/v1/personas/{id}/calibration",
    pathParams: ["id"],
    queryParams: [],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "resources.read",
    recentSignIn: false,
  },
  getCampaign: {
    method: "GET",
    path: "/v1/campaigns/{id}",
    pathParams: ["id"],
    queryParams: [],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "resources.read",
    recentSignIn: false,
  },
  getCompany: {
    method: "GET",
    path: "/v1/companies/{id}",
    pathParams: ["id"],
    queryParams: [],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "resources.read",
    recentSignIn: false,
  },
  getCompanyDirectory: {
    method: "GET",
    path: "/v1/company-directory",
    pathParams: [],
    queryParams: [],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "resources.read",
    recentSignIn: false,
  },
  getCompanyDirectoryCountry: {
    method: "GET",
    path: "/v1/company-directory/{country}",
    pathParams: ["country"],
    queryParams: ["q"],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "resources.read",
    recentSignIn: false,
  },
  getCompanyFit: {
    method: "GET",
    path: "/v1/fit/{companyId}",
    pathParams: ["companyId"],
    queryParams: ["personaId"],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "resources.read",
    recentSignIn: false,
  },
  getCompanyTimeline: {
    method: "GET",
    path: "/v1/companies/{id}/timeline",
    pathParams: ["id"],
    queryParams: ["cursor", "limit"],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "resources.read",
    recentSignIn: false,
  },
  getConfig: {
    method: "GET",
    path: "/config.json",
    pathParams: [],
    queryParams: [],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "public",
    recentSignIn: false,
  },
  getDeployment: {
    method: "GET",
    path: "/v1/deployment",
    pathParams: [],
    queryParams: [],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "instance_settings.read",
    recentSignIn: false,
  },
  getDraft: {
    method: "GET",
    path: "/v1/drafts/{id}",
    pathParams: ["id"],
    queryParams: [],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "threads.read_shared",
    recentSignIn: false,
  },
  getEmailGroup: {
    method: "GET",
    path: "/v1/email-groups/{id}",
    pathParams: ["id"],
    queryParams: [],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "resources.read",
    recentSignIn: false,
  },
  getEvent: {
    method: "GET",
    path: "/v1/events/{id}",
    pathParams: ["id"],
    queryParams: [],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "events.read",
    recentSignIn: false,
  },
  getEventArchive: {
    method: "GET",
    path: "/v1/events/archives/{id}",
    pathParams: ["id"],
    queryParams: ["cursor", "limit", "type", "subject", "correlationId"],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "events.read",
    recentSignIn: false,
  },
  getExport: {
    method: "GET",
    path: "/v1/exports/{id}",
    pathParams: ["id"],
    queryParams: [],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "data.export",
    recentSignIn: false,
  },
  getHealth: {
    method: "GET",
    path: "/health",
    pathParams: [],
    queryParams: [],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "public",
    recentSignIn: false,
  },
  getImport: {
    method: "GET",
    path: "/v1/imports/{id}",
    pathParams: ["id"],
    queryParams: [],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "resources.read",
    recentSignIn: false,
  },
  getInstanceSetting: {
    method: "GET",
    path: "/v1/settings/{section}/instance",
    pathParams: ["section"],
    queryParams: [],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "instance_settings.read",
    recentSignIn: false,
  },
  getMailboxConnectOptions: {
    method: "GET",
    path: "/v1/mailboxes/connect-options",
    pathParams: [],
    queryParams: [],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "mailboxes.connect",
    recentSignIn: false,
  },
  getMailboxHealth: {
    method: "GET",
    path: "/v1/mailboxes/health",
    pathParams: [],
    queryParams: ["fields"],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "resources.read",
    recentSignIn: false,
  },
  getMessageTrackingActivity: {
    method: "GET",
    path: "/v1/tracking/messages/{messageId}/activity",
    pathParams: ["messageId"],
    queryParams: ["include"],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "resources.read",
    recentSignIn: false,
  },
  getOffer: {
    method: "GET",
    path: "/v1/offers/{id}",
    pathParams: ["id"],
    queryParams: ["version"],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "resources.read",
    recentSignIn: false,
  },
  getOpenApiDocument: {
    method: "GET",
    path: "/openapi.json",
    pathParams: [],
    queryParams: [],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "public",
    recentSignIn: false,
  },
  getPersona: {
    method: "GET",
    path: "/v1/personas/{id}",
    pathParams: ["id"],
    queryParams: ["version"],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "resources.read",
    recentSignIn: false,
  },
  getPersonaResearch: {
    method: "GET",
    path: "/v1/personas/{id}/research",
    pathParams: ["id"],
    queryParams: [],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "resources.read",
    recentSignIn: false,
  },
  getProspectDirectory: {
    method: "GET",
    path: "/v1/campaigns/directory",
    pathParams: [],
    queryParams: ["contactIds", "companyIds"],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "resources.read",
    recentSignIn: false,
  },
  getResults: {
    method: "GET",
    path: "/v1/results",
    pathParams: [],
    queryParams: ["campaignId", "days"],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "resources.read",
    recentSignIn: false,
  },
  getReviewItem: {
    method: "GET",
    path: "/v1/review/{contactId}",
    pathParams: ["contactId"],
    queryParams: ["runId", "campaignId"],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "resources.read",
    recentSignIn: false,
  },
  getSendSchedule: {
    method: "GET",
    path: "/v1/send-queue/schedule",
    pathParams: [],
    queryParams: [],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "resources.read",
    recentSignIn: false,
  },
  getSequence: {
    method: "GET",
    path: "/v1/sequences/{id}",
    pathParams: ["id"],
    queryParams: ["version"],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "resources.read",
    recentSignIn: false,
  },
  getSetting: {
    method: "GET",
    path: "/v1/settings/{section}",
    pathParams: ["section"],
    queryParams: [],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "settings.read",
    recentSignIn: false,
  },
  getSetupStatus: {
    method: "GET",
    path: "/v1/setup/status",
    pathParams: [],
    queryParams: [],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "public",
    recentSignIn: false,
  },
  getTask: {
    method: "GET",
    path: "/v1/tasks/{taskId}",
    pathParams: ["taskId"],
    queryParams: [],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "resources.read",
    recentSignIn: false,
  },
  getThread: {
    method: "GET",
    path: "/v1/threads/{id}",
    pathParams: ["id"],
    queryParams: [],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "threads.read_shared",
    recentSignIn: false,
  },
  getThreadDraft: {
    method: "GET",
    path: "/v1/drafts",
    pathParams: [],
    queryParams: ["threadId"],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "threads.read_shared",
    recentSignIn: false,
  },
  getTrackingDomainsSetup: {
    method: "GET",
    path: "/v1/tracking-domains/setup",
    pathParams: [],
    queryParams: [],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "instance_settings.read",
    recentSignIn: false,
  },
  giveBackTask: {
    method: "POST",
    path: "/v1/tasks/{taskId}/give-back",
    pathParams: ["taskId"],
    queryParams: [],
    headerParams: [],
    body: true,
    successStatus: 200,
    permission: "offers.update",
    recentSignIn: false,
  },
  holdTask: {
    method: "POST",
    path: "/v1/tasks/{taskId}/hold",
    pathParams: ["taskId"],
    queryParams: [],
    headerParams: [],
    body: true,
    successStatus: 200,
    permission: "offers.update",
    recentSignIn: false,
  },
  importDoNotContact: {
    method: "POST",
    path: "/v1/campaigns/do-not-contact/import",
    pathParams: [],
    queryParams: [],
    headerParams: [],
    body: true,
    successStatus: 200,
    permission: "campaigns.launch",
    recentSignIn: false,
  },
  improveTaskType: {
    method: "POST",
    path: "/v1/task-types/{typeId}/improve",
    pathParams: ["typeId"],
    queryParams: [],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "offers.update",
    recentSignIn: false,
  },
  issueLiveTicket: {
    method: "POST",
    path: "/v1/live/tickets",
    pathParams: [],
    queryParams: [],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "threads.read_shared",
    recentSignIn: false,
  },
  launchCampaign: {
    method: "POST",
    path: "/v1/campaigns/{id}/launch",
    pathParams: ["id"],
    queryParams: [],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "campaigns.launch",
    recentSignIn: false,
  },
  limitTaskAgent: {
    method: "PUT",
    path: "/v1/task-agents/{agentId}/types",
    pathParams: ["agentId"],
    queryParams: [],
    headerParams: [],
    body: true,
    successStatus: 200,
    permission: "drafts.approve",
    recentSignIn: false,
  },
  listAccountSuggestions: {
    method: "GET",
    path: "/v1/companies/{id}/account/suggestions",
    pathParams: ["id"],
    queryParams: [],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "resources.read",
    recentSignIn: false,
  },
  listApiKeys: {
    method: "GET",
    path: "/v1/api-keys",
    pathParams: [],
    queryParams: ["fields"],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "settings.update",
    recentSignIn: false,
  },
  listAttributes: {
    method: "GET",
    path: "/v1/attributes",
    pathParams: [],
    queryParams: ["appliesTo", "archived", "fields"],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "resources.read",
    recentSignIn: false,
  },
  listBookingConnections: {
    method: "GET",
    path: "/v1/booking-connections",
    pathParams: [],
    queryParams: [],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "settings.read",
    recentSignIn: false,
  },
  listCampaignEnrollments: {
    method: "GET",
    path: "/v1/campaigns/{id}/enrollments",
    pathParams: ["id"],
    queryParams: ["before", "cursor", "limit", "include", "sort", "status", "mailboxId", "fields"],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "resources.read",
    recentSignIn: false,
  },
  listCampaigns: {
    method: "GET",
    path: "/v1/campaigns",
    pathParams: [],
    queryParams: [
      "before",
      "cursor",
      "limit",
      "include",
      "sort",
      "status",
      "personaId",
      "offerId",
      "fields",
    ],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "resources.read",
    recentSignIn: false,
  },
  listCompanies: {
    method: "GET",
    path: "/v1/companies",
    pathParams: [],
    queryParams: [
      "before",
      "cursor",
      "limit",
      "include",
      "sort",
      "archived",
      "q",
      "stage",
      "industry",
      "source",
      "importId",
      "addedSince",
      "addedUntil",
      "fields",
      "signal",
      "withoutSignal",
      "attribute",
      "attributeValue",
      "attributeAtLeast",
      "attributeAtMost",
      "withoutAttribute",
    ],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "resources.read",
    recentSignIn: false,
  },
  listContactEmails: {
    method: "GET",
    path: "/v1/contacts/emails",
    pathParams: [],
    queryParams: ["companyId", "fields"],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "resources.read",
    recentSignIn: false,
  },
  listDeadLetters: {
    method: "GET",
    path: "/v1/dead-letters",
    pathParams: [],
    queryParams: ["before", "cursor", "limit", "sort", "status", "fields"],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "events.read",
    recentSignIn: false,
  },
  listDoNotContact: {
    method: "GET",
    path: "/v1/campaigns/do-not-contact",
    pathParams: [],
    queryParams: ["after", "cursor", "limit", "include", "sort", "fields"],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "resources.read",
    recentSignIn: false,
  },
  listDraftVersions: {
    method: "GET",
    path: "/v1/drafts/{id}/versions",
    pathParams: ["id"],
    queryParams: ["before", "cursor", "limit", "sort", "fields"],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "threads.read_shared",
    recentSignIn: false,
  },
  listEmailGroups: {
    method: "GET",
    path: "/v1/email-groups",
    pathParams: [],
    queryParams: [],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "resources.read",
    recentSignIn: false,
  },
  listEnrollments: {
    method: "GET",
    path: "/v1/sequences/{id}/enrollments",
    pathParams: ["id"],
    queryParams: ["before", "cursor", "limit", "include", "sort", "status", "mailboxId", "fields"],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "resources.read",
    recentSignIn: false,
  },
  listEventArchives: {
    method: "GET",
    path: "/v1/events/archives",
    pathParams: [],
    queryParams: ["cursor", "limit", "sort", "since", "until", "fields"],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "events.read",
    recentSignIn: false,
  },
  listEvents: {
    method: "GET",
    path: "/v1/events",
    pathParams: [],
    queryParams: [
      "before",
      "cursor",
      "limit",
      "sort",
      "correlationId",
      "subject",
      "type",
      "since",
      "until",
      "fields",
    ],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "events.read",
    recentSignIn: false,
  },
  listExports: {
    method: "GET",
    path: "/v1/exports",
    pathParams: [],
    queryParams: [],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "data.export",
    recentSignIn: false,
  },
  listGoals: {
    method: "GET",
    path: "/v1/goals",
    pathParams: [],
    queryParams: ["archived", "fields"],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "resources.read",
    recentSignIn: false,
  },
  listImports: {
    method: "GET",
    path: "/v1/imports",
    pathParams: [],
    queryParams: ["fields"],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "resources.read",
    recentSignIn: false,
  },
  listInstanceProviderApps: {
    method: "GET",
    path: "/v1/provider-apps/instance",
    pathParams: [],
    queryParams: [],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "instance_settings.read",
    recentSignIn: false,
  },
  listLibraryPersonas: {
    method: "GET",
    path: "/v1/template-library/personas",
    pathParams: [],
    queryParams: ["industry", "goal", "fields"],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "resources.read",
    recentSignIn: false,
  },
  listLibrarySequences: {
    method: "GET",
    path: "/v1/template-library/sequences",
    pathParams: [],
    queryParams: ["industry", "goal", "fields"],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "resources.read",
    recentSignIn: false,
  },
  listMailboxes: {
    method: "GET",
    path: "/v1/mailboxes",
    pathParams: [],
    queryParams: ["fields"],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "resources.read",
    recentSignIn: false,
  },
  listNewPeople: {
    method: "GET",
    path: "/v1/personas/{id}/new-people",
    pathParams: ["id"],
    queryParams: [],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "resources.read",
    recentSignIn: false,
  },
  listOffers: {
    method: "GET",
    path: "/v1/offers",
    pathParams: [],
    queryParams: ["before", "cursor", "limit", "include", "sort", "archived", "fields"],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "resources.read",
    recentSignIn: false,
  },
  listPendingTransfers: {
    method: "GET",
    path: "/v1/ownership/transfers",
    pathParams: [],
    queryParams: ["after", "cursor", "limit", "sort", "fields"],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "ownership.manage",
    recentSignIn: false,
  },
  listPeople: {
    method: "GET",
    path: "/v1/places",
    pathParams: [],
    queryParams: [
      "stage",
      "companyId",
      "q",
      "attribute",
      "attributeValue",
      "attributeAtLeast",
      "attributeAtMost",
      "withoutAttribute",
      "before",
      "cursor",
      "limit",
      "fields",
    ],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "resources.read",
    recentSignIn: false,
  },
  listPersonas: {
    method: "GET",
    path: "/v1/personas",
    pathParams: [],
    queryParams: ["after", "cursor", "limit", "archived", "fields"],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "resources.read",
    recentSignIn: false,
  },
  listPlacementTests: {
    method: "GET",
    path: "/v1/mailboxes/{id}/placement-tests",
    pathParams: ["id"],
    queryParams: ["fields"],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "resources.read",
    recentSignIn: false,
  },
  listProviderApps: {
    method: "GET",
    path: "/v1/provider-apps",
    pathParams: [],
    queryParams: [],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "settings.read",
    recentSignIn: false,
  },
  listRejectedCompanies: {
    method: "GET",
    path: "/v1/fit/rejected",
    pathParams: [],
    queryParams: ["before", "cursor", "limit", "sort", "personaId", "fields"],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "resources.read",
    recentSignIn: false,
  },
  listResources: {
    method: "GET",
    path: "/v1/resources",
    pathParams: [],
    queryParams: ["type", "after", "cursor", "limit", "fields"],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "resources.read",
    recentSignIn: false,
  },
  listResultThreads: {
    method: "GET",
    path: "/v1/results/threads",
    pathParams: [],
    queryParams: [
      "campaignId",
      "days",
      "dimension",
      "key",
      "measure",
      "offset",
      "cursor",
      "limit",
      "fields",
    ],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "threads.read_shared",
    recentSignIn: false,
  },
  listReviewQueue: {
    method: "GET",
    path: "/v1/review",
    pathParams: [],
    queryParams: ["offset", "cursor", "limit", "sort", "personaId", "fields"],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "resources.read",
    recentSignIn: false,
  },
  listSavedViews: {
    method: "GET",
    path: "/v1/saved-views",
    pathParams: [],
    queryParams: [],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "threads.read_shared",
    recentSignIn: false,
  },
  listSenderDetails: {
    method: "GET",
    path: "/v1/mailboxes/sender-details",
    pathParams: [],
    queryParams: [],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "resources.read",
    recentSignIn: false,
  },
  listSendingDomains: {
    method: "GET",
    path: "/v1/domains",
    pathParams: [],
    queryParams: ["fields"],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "settings.read",
    recentSignIn: false,
  },
  listSequences: {
    method: "GET",
    path: "/v1/sequences",
    pathParams: [],
    queryParams: ["before", "cursor", "limit", "include", "sort", "archived", "fields"],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "resources.read",
    recentSignIn: false,
  },
  listSignatures: {
    method: "GET",
    path: "/v1/mailboxes/signatures",
    pathParams: [],
    queryParams: [],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "resources.read",
    recentSignIn: false,
  },
  listSiteSignals: {
    method: "GET",
    path: "/v1/site-signals",
    pathParams: [],
    queryParams: ["fields"],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "resources.read",
    recentSignIn: false,
  },
  listStuckSends: {
    method: "GET",
    path: "/v1/sends/stuck",
    pathParams: [],
    queryParams: ["threadId", "keys"],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "threads.read_shared",
    recentSignIn: false,
  },
  listTaskAgents: {
    method: "GET",
    path: "/v1/task-agents",
    pathParams: [],
    queryParams: ["fields"],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "resources.read",
    recentSignIn: false,
  },
  listTaskRules: {
    method: "GET",
    path: "/v1/task-rules",
    pathParams: [],
    queryParams: ["fields"],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "resources.read",
    recentSignIn: false,
  },
  listTaskTypeVersions: {
    method: "GET",
    path: "/v1/task-types/{typeId}/versions",
    pathParams: ["typeId"],
    queryParams: [],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "resources.read",
    recentSignIn: false,
  },
  listTaskTypes: {
    method: "GET",
    path: "/v1/task-types",
    pathParams: [],
    queryParams: ["fields"],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "resources.read",
    recentSignIn: false,
  },
  listTasks: {
    method: "GET",
    path: "/v1/tasks",
    pathParams: [],
    queryParams: [
      "group",
      "typeId",
      "companyId",
      "contactId",
      "threadId",
      "page",
      "cursor",
      "limit",
      "fields",
    ],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "resources.read",
    recentSignIn: false,
  },
  listThreads: {
    method: "GET",
    path: "/v1/threads",
    pathParams: [],
    queryParams: [
      "view",
      "mailboxId",
      "filter",
      "assigned",
      "before",
      "cursor",
      "limit",
      "sort",
      "fields",
    ],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "threads.read_shared",
    recentSignIn: false,
  },
  listTrackingControls: {
    method: "GET",
    path: "/v1/tracking/controls",
    pathParams: [],
    queryParams: [],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "resources.read",
    recentSignIn: false,
  },
  listTrackingDomains: {
    method: "GET",
    path: "/v1/tracking-domains",
    pathParams: [],
    queryParams: ["fields"],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "settings.read",
    recentSignIn: false,
  },
  listWaitingEmails: {
    method: "GET",
    path: "/v1/send-queue",
    pathParams: [],
    queryParams: ["fields"],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "resources.read",
    recentSignIn: false,
  },
  listWaitingSharedDrafts: {
    method: "GET",
    path: "/v1/drafts/waiting",
    pathParams: [],
    queryParams: ["before", "cursor", "limit", "include", "sort", "mailboxId", "fields"],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "drafts.approve_shared",
    recentSignIn: false,
  },
  listWebhookDeliveries: {
    method: "GET",
    path: "/v1/webhook-endpoints/{id}/deliveries",
    pathParams: ["id"],
    queryParams: ["before", "cursor", "limit", "include", "sort", "status", "eventType", "fields"],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "settings.update",
    recentSignIn: false,
  },
  listWebhookEndpoints: {
    method: "GET",
    path: "/v1/webhook-endpoints",
    pathParams: [],
    queryParams: ["fields"],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "settings.update",
    recentSignIn: false,
  },
  listWins: {
    method: "GET",
    path: "/v1/wins",
    pathParams: [],
    queryParams: [
      "cursor",
      "limit",
      "include",
      "sort",
      "companyId",
      "contactId",
      "goal",
      "win",
      "status",
      "fields",
    ],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "resources.read",
    recentSignIn: false,
  },
  markCalibrationCompany: {
    method: "PUT",
    path: "/v1/personas/{id}/calibration/marks/{companyId}",
    pathParams: ["id", "companyId"],
    queryParams: [],
    headerParams: [],
    body: true,
    successStatus: 200,
    permission: "offers.update",
    recentSignIn: false,
  },
  moveBackCompany: {
    method: "POST",
    path: "/v1/fit/{companyId}/move-back",
    pathParams: ["companyId"],
    queryParams: ["personaId"],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "campaigns.launch",
    recentSignIn: false,
  },
  pauseCampaign: {
    method: "POST",
    path: "/v1/campaigns/{id}/pause",
    pathParams: ["id"],
    queryParams: [],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "campaigns.launch",
    recentSignIn: false,
  },
  pauseMailboxSends: {
    method: "POST",
    path: "/v1/mailboxes/{id}/pause",
    pathParams: ["id"],
    queryParams: [],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "mailboxes.connect",
    recentSignIn: false,
  },
  pauseTaskAgents: {
    method: "POST",
    path: "/v1/task-agents/pause",
    pathParams: [],
    queryParams: [],
    headerParams: [],
    body: true,
    successStatus: 200,
    permission: "drafts.approve",
    recentSignIn: false,
  },
  pickThreadIntent: {
    method: "PUT",
    path: "/v1/threads/{id}/intent",
    pathParams: ["id"],
    queryParams: [],
    headerParams: [],
    body: true,
    successStatus: 200,
    permission: "threads.label",
    recentSignIn: false,
  },
  previewImport: {
    method: "POST",
    path: "/v1/imports/preview",
    pathParams: [],
    queryParams: [],
    headerParams: [],
    body: true,
    successStatus: 200,
    permission: "campaigns.launch",
    recentSignIn: false,
  },
  readAccess: {
    method: "GET",
    path: "/v1/auth/access",
    pathParams: [],
    queryParams: [],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "public",
    recentSignIn: false,
  },
  readSession: {
    method: "GET",
    path: "/v1/auth/session",
    pathParams: [],
    queryParams: [],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "public",
    recentSignIn: false,
  },
  receiveBooking: {
    method: "POST",
    path: "/v1/webhooks/bookings/{workspaceId}/{connectionId}",
    pathParams: ["workspaceId", "connectionId"],
    queryParams: [],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "public",
    recentSignIn: false,
  },
  receiveBuildBaseWebhook: {
    method: "POST",
    path: "/v1/webhooks/buildbase",
    pathParams: [],
    queryParams: [],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "public",
    recentSignIn: false,
  },
  receiveGmailPush: {
    method: "POST",
    path: "/v1/webhooks/gmail/{account}/{providerAppId}",
    pathParams: ["account", "providerAppId"],
    queryParams: [],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "public",
    recentSignIn: false,
  },
  recordWin: {
    method: "POST",
    path: "/v1/wins",
    pathParams: [],
    queryParams: [],
    headerParams: [],
    body: true,
    successStatus: 200,
    permission: "threads.label",
    recentSignIn: false,
  },
  rejectAngle: {
    method: "POST",
    path: "/v1/review/{contactId}/reject",
    pathParams: ["contactId"],
    queryParams: [],
    headerParams: [],
    body: true,
    successStatus: 200,
    permission: "drafts.approve",
    recentSignIn: false,
  },
  removeAccountCommitment: {
    method: "DELETE",
    path: "/v1/companies/{id}/account/commitments/{commitmentId}",
    pathParams: ["id", "commitmentId"],
    queryParams: [],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "threads.label",
    recentSignIn: false,
  },
  removeAccountIntroduction: {
    method: "DELETE",
    path: "/v1/companies/{id}/account/introductions/{introducedBy}/{name}",
    pathParams: ["id", "introducedBy", "name"],
    queryParams: [],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "threads.label",
    recentSignIn: false,
  },
  removeAccountNote: {
    method: "DELETE",
    path: "/v1/companies/{id}/account/notes/{noteId}",
    pathParams: ["id", "noteId"],
    queryParams: [],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "threads.label",
    recentSignIn: false,
  },
  removeAccountRelationship: {
    method: "DELETE",
    path: "/v1/companies/{id}/account/relationships/{relationshipId}",
    pathParams: ["id", "relationshipId"],
    queryParams: [],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "threads.label",
    recentSignIn: false,
  },
  removeApprovedAnswer: {
    method: "DELETE",
    path: "/v1/offers/{id}/answers/{number}",
    pathParams: ["id", "number"],
    queryParams: [],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "offers.update",
    recentSignIn: false,
  },
  removeBookingConnection: {
    method: "DELETE",
    path: "/v1/booking-connections/{id}",
    pathParams: ["id"],
    queryParams: [],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "settings.update",
    recentSignIn: false,
  },
  removeDeploymentAgentClient: {
    method: "DELETE",
    path: "/v1/deployment/agent-client",
    pathParams: [],
    queryParams: [],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "instance_settings.update",
    recentSignIn: true,
  },
  removeDoNotContact: {
    method: "DELETE",
    path: "/v1/campaigns/do-not-contact/{domain}",
    pathParams: ["domain"],
    queryParams: [],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "campaigns.launch",
    recentSignIn: false,
  },
  removeMailbox: {
    method: "DELETE",
    path: "/v1/mailboxes/{id}",
    pathParams: ["id"],
    queryParams: [],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "mailboxes.connect",
    recentSignIn: true,
  },
  removeSavedView: {
    method: "DELETE",
    path: "/v1/saved-views/{name}",
    pathParams: ["name"],
    queryParams: [],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "threads.read_shared",
    recentSignIn: false,
  },
  removeSendingDomain: {
    method: "DELETE",
    path: "/v1/domains/{id}",
    pathParams: ["id"],
    queryParams: [],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "settings.update",
    recentSignIn: false,
  },
  removeTrackingDomain: {
    method: "DELETE",
    path: "/v1/tracking-domains/{id}",
    pathParams: ["id"],
    queryParams: [],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "settings.update",
    recentSignIn: false,
  },
  removeWebhookEndpoint: {
    method: "DELETE",
    path: "/v1/webhook-endpoints/{id}",
    pathParams: ["id"],
    queryParams: [],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "settings.update",
    recentSignIn: false,
  },
  replayDeadLetter: {
    method: "POST",
    path: "/v1/dead-letters/{id}/replay",
    pathParams: ["id"],
    queryParams: [],
    headerParams: [],
    body: false,
    successStatus: 202,
    permission: "dead_letters.replay",
    recentSignIn: false,
  },
  replayWebhookDelivery: {
    method: "POST",
    path: "/v1/webhook-endpoints/{id}/deliveries/{deliveryId}/replay",
    pathParams: ["id", "deliveryId"],
    queryParams: [],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "settings.update",
    recentSignIn: false,
  },
  requestExport: {
    method: "POST",
    path: "/v1/exports",
    pathParams: [],
    queryParams: [],
    headerParams: [],
    body: false,
    successStatus: 202,
    permission: "data.export",
    recentSignIn: true,
  },
  rereadAccountMemory: {
    method: "POST",
    path: "/v1/companies/account-memory/reread",
    pathParams: [],
    queryParams: [],
    headerParams: [],
    body: true,
    successStatus: 200,
    permission: "settings.update",
    recentSignIn: false,
  },
  researchCompanies: {
    method: "POST",
    path: "/v1/personas/{id}/research",
    pathParams: ["id"],
    queryParams: [],
    headerParams: [],
    body: true,
    successStatus: 202,
    permission: "offers.update",
    recentSignIn: false,
  },
  restoreAttribute: {
    method: "POST",
    path: "/v1/attributes/{attributeId}/restore",
    pathParams: ["attributeId"],
    queryParams: [],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "settings.update",
    recentSignIn: false,
  },
  restoreCompany: {
    method: "POST",
    path: "/v1/companies/{id}/restore",
    pathParams: ["id"],
    queryParams: [],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "campaigns.launch",
    recentSignIn: false,
  },
  restoreGoal: {
    method: "POST",
    path: "/v1/goals/{goal}/restore",
    pathParams: ["goal"],
    queryParams: [],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "offers.update",
    recentSignIn: false,
  },
  restoreOffer: {
    method: "POST",
    path: "/v1/offers/{id}/restore",
    pathParams: ["id"],
    queryParams: [],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "offers.update",
    recentSignIn: false,
  },
  restorePersona: {
    method: "POST",
    path: "/v1/personas/{id}/restore",
    pathParams: ["id"],
    queryParams: [],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "offers.update",
    recentSignIn: false,
  },
  restoreSequence: {
    method: "POST",
    path: "/v1/sequences/{id}/restore",
    pathParams: ["id"],
    queryParams: [],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "campaigns.launch",
    recentSignIn: false,
  },
  resumeCampaign: {
    method: "POST",
    path: "/v1/campaigns/{id}/resume",
    pathParams: ["id"],
    queryParams: [],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "campaigns.launch",
    recentSignIn: false,
  },
  resumeMailboxSends: {
    method: "POST",
    path: "/v1/mailboxes/{id}/resume",
    pathParams: ["id"],
    queryParams: [],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "mailboxes.connect",
    recentSignIn: false,
  },
  revokeApiKey: {
    method: "DELETE",
    path: "/v1/api-keys/{id}",
    pathParams: ["id"],
    queryParams: [],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "settings.update",
    recentSignIn: false,
  },
  rewriteDraft: {
    method: "POST",
    path: "/v1/drafts/{id}/rewrite",
    pathParams: ["id"],
    queryParams: [],
    headerParams: [],
    body: true,
    successStatus: 200,
    permission: "drafts.approve",
    recentSignIn: false,
  },
  runDeploymentCheck: {
    method: "POST",
    path: "/v1/deployment/checks/{check}",
    pathParams: ["check"],
    queryParams: [],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "instance_settings.read",
    recentSignIn: false,
  },
  runImport: {
    method: "POST",
    path: "/v1/imports",
    pathParams: [],
    queryParams: [],
    headerParams: ["Idempotency-Key"],
    body: true,
    successStatus: 201,
    permission: "campaigns.launch",
    recentSignIn: false,
  },
  saveAutoApproval: {
    method: "PUT",
    path: "/v1/auto-approval",
    pathParams: [],
    queryParams: [],
    headerParams: [],
    body: true,
    successStatus: 200,
    permission: "settings.update",
    recentSignIn: false,
  },
  saveBounceLimits: {
    method: "PUT",
    path: "/v1/mailboxes/{id}/bounce-limits",
    pathParams: ["id"],
    queryParams: [],
    headerParams: [],
    body: true,
    successStatus: 200,
    permission: "settings.update",
    recentSignIn: false,
  },
  saveBuildBaseWebhookSecret: {
    method: "PUT",
    path: "/v1/webhooks/buildbase/secret",
    pathParams: [],
    queryParams: [],
    headerParams: [],
    body: true,
    successStatus: 200,
    permission: "instance_settings.update",
    recentSignIn: true,
  },
  saveCloudflareToken: {
    method: "PUT",
    path: "/v1/domains/cloudflare-token",
    pathParams: [],
    queryParams: [],
    headerParams: [],
    body: true,
    successStatus: 200,
    permission: "settings.update",
    recentSignIn: true,
  },
  saveDeploymentAgentClient: {
    method: "PUT",
    path: "/v1/deployment/agent-client",
    pathParams: [],
    queryParams: [],
    headerParams: [],
    body: true,
    successStatus: 200,
    permission: "instance_settings.update",
    recentSignIn: true,
  },
  saveDeploymentBuildBase: {
    method: "PUT",
    path: "/v1/deployment/buildbase",
    pathParams: [],
    queryParams: [],
    headerParams: [],
    body: true,
    successStatus: 200,
    permission: "instance_settings.update",
    recentSignIn: true,
  },
  saveGoal: {
    method: "PUT",
    path: "/v1/goals/{goal}",
    pathParams: ["goal"],
    queryParams: [],
    headerParams: [],
    body: true,
    successStatus: 200,
    permission: "offers.update",
    recentSignIn: false,
  },
  saveOfferVersion: {
    method: "PUT",
    path: "/v1/offers/{id}",
    pathParams: ["id"],
    queryParams: [],
    headerParams: [],
    body: true,
    successStatus: 200,
    permission: "offers.update",
    recentSignIn: false,
  },
  savePersonaVersion: {
    method: "PUT",
    path: "/v1/personas/{id}",
    pathParams: ["id"],
    queryParams: [],
    headerParams: [],
    body: true,
    successStatus: 200,
    permission: "offers.update",
    recentSignIn: false,
  },
  saveSavedView: {
    method: "PUT",
    path: "/v1/saved-views/{name}",
    pathParams: ["name"],
    queryParams: [],
    headerParams: [],
    body: true,
    successStatus: 200,
    permission: "threads.read_shared",
    recentSignIn: false,
  },
  saveSenderDetails: {
    method: "PUT",
    path: "/v1/mailboxes/{id}/sender-details",
    pathParams: ["id"],
    queryParams: [],
    headerParams: [],
    body: true,
    successStatus: 200,
    permission: "mailboxes.connect",
    recentSignIn: false,
  },
  saveSequenceVersion: {
    method: "PUT",
    path: "/v1/sequences/{id}",
    pathParams: ["id"],
    queryParams: [],
    headerParams: [],
    body: true,
    successStatus: 200,
    permission: "campaigns.launch",
    recentSignIn: false,
  },
  saveSetupAppOrigins: {
    method: "PUT",
    path: "/v1/setup/app-origins",
    pathParams: [],
    queryParams: [],
    headerParams: [],
    body: true,
    successStatus: 200,
    permission: "public",
    recentSignIn: false,
  },
  saveSetupBuildBase: {
    method: "POST",
    path: "/v1/setup/buildbase",
    pathParams: [],
    queryParams: [],
    headerParams: [],
    body: true,
    successStatus: 200,
    permission: "public",
    recentSignIn: false,
  },
  saveSignature: {
    method: "PUT",
    path: "/v1/mailboxes/signatures",
    pathParams: [],
    queryParams: [],
    headerParams: [],
    body: true,
    successStatus: 200,
    permission: "mailboxes.connect",
    recentSignIn: false,
  },
  saveTrackingDomainsSetup: {
    method: "PUT",
    path: "/v1/tracking-domains/setup",
    pathParams: [],
    queryParams: [],
    headerParams: [],
    body: true,
    successStatus: 200,
    permission: "instance_settings.update",
    recentSignIn: true,
  },
  searchCompanyDirectory: {
    method: "GET",
    path: "/v1/company-directory/{country}/companies",
    pathParams: ["country"],
    queryParams: ["kind", "region", "town", "name", "size", "cursor", "limit"],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "resources.read",
    recentSignIn: false,
  },
  searchThreads: {
    method: "GET",
    path: "/v1/search",
    pathParams: [],
    queryParams: [
      "q",
      "view",
      "mailboxId",
      "filter",
      "assigned",
      "before",
      "cursor",
      "limit",
      "sort",
      "fields",
    ],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "threads.read_shared",
    recentSignIn: false,
  },
  sendBackEmailGroup: {
    method: "POST",
    path: "/v1/email-groups/{id}/send-back",
    pathParams: ["id"],
    queryParams: [],
    headerParams: [],
    body: true,
    successStatus: 200,
    permission: "drafts.approve",
    recentSignIn: false,
  },
  sendTaskResult: {
    method: "POST",
    path: "/v1/tasks/{taskId}/result",
    pathParams: ["taskId"],
    queryParams: [],
    headerParams: [],
    body: true,
    successStatus: 200,
    permission: "offers.update",
    recentSignIn: false,
  },
  sendTestEmail: {
    method: "POST",
    path: "/v1/mailboxes/{id}/test-email",
    pathParams: ["id"],
    queryParams: [],
    headerParams: [],
    body: true,
    successStatus: 200,
    permission: "mailboxes.connect",
    recentSignIn: false,
  },
  setAttributeValue: {
    method: "PUT",
    path: "/v1/attributes/values/{target}/{entityId}/{attributeId}",
    pathParams: ["target", "entityId", "attributeId"],
    queryParams: [],
    headerParams: [],
    body: true,
    successStatus: 200,
    permission: "threads.label",
    recentSignIn: false,
  },
  setCampaignTracking: {
    method: "PUT",
    path: "/v1/tracking/controls/campaigns/{campaignId}",
    pathParams: ["campaignId"],
    queryParams: [],
    headerParams: [],
    body: true,
    successStatus: 200,
    permission: "campaigns.launch",
    recentSignIn: false,
  },
  setStepTracking: {
    method: "PUT",
    path: "/v1/tracking/controls/sequences/{sequenceId}/steps/{position}",
    pathParams: ["sequenceId", "position"],
    queryParams: [],
    headerParams: [],
    body: true,
    successStatus: 200,
    permission: "campaigns.launch",
    recentSignIn: false,
  },
  settleStuckSend: {
    method: "POST",
    path: "/v1/sends/{id}/settle",
    pathParams: ["id"],
    queryParams: [],
    headerParams: [],
    body: true,
    successStatus: 200,
    permission: "campaigns.launch",
    recentSignIn: false,
  },
  signOut: {
    method: "POST",
    path: "/v1/auth/signout",
    pathParams: [],
    queryParams: [],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "public",
    recentSignIn: false,
  },
  startCalibration: {
    method: "POST",
    path: "/v1/personas/{id}/calibration",
    pathParams: ["id"],
    queryParams: [],
    headerParams: [],
    body: false,
    successStatus: 201,
    permission: "offers.update",
    recentSignIn: false,
  },
  startEmailGroup: {
    method: "POST",
    path: "/v1/email-groups",
    pathParams: [],
    queryParams: [],
    headerParams: [],
    body: true,
    successStatus: 201,
    permission: "drafts.approve",
    recentSignIn: false,
  },
  startLibraryPersona: {
    method: "POST",
    path: "/v1/template-library/personas/{id}/start",
    pathParams: ["id"],
    queryParams: [],
    headerParams: [],
    body: true,
    successStatus: 201,
    permission: "offers.update",
    recentSignIn: false,
  },
  startLibrarySequence: {
    method: "POST",
    path: "/v1/template-library/sequences/{id}/start",
    pathParams: ["id"],
    queryParams: [],
    headerParams: [],
    body: true,
    successStatus: 201,
    permission: "campaigns.launch",
    recentSignIn: false,
  },
  startMailboxOAuth: {
    method: "POST",
    path: "/v1/mailboxes/oauth/start",
    pathParams: [],
    queryParams: [],
    headerParams: [],
    body: true,
    successStatus: 200,
    permission: "mailboxes.connect",
    recentSignIn: false,
  },
  startPlacementTest: {
    method: "POST",
    path: "/v1/mailboxes/{id}/placement-tests",
    pathParams: ["id"],
    queryParams: [],
    headerParams: [],
    body: true,
    successStatus: 201,
    permission: "mailboxes.connect",
    recentSignIn: false,
  },
  startThreadDraft: {
    method: "POST",
    path: "/v1/threads/{id}/draft",
    pathParams: ["id"],
    queryParams: [],
    headerParams: [],
    body: true,
    successStatus: 201,
    permission: "drafts.approve",
    recentSignIn: false,
  },
  stopEmailGroup: {
    method: "POST",
    path: "/v1/email-groups/{id}/stop",
    pathParams: ["id"],
    queryParams: [],
    headerParams: [],
    body: true,
    successStatus: 200,
    permission: "drafts.approve",
    recentSignIn: false,
  },
  stopEnrollment: {
    method: "POST",
    path: "/v1/enrollments/{id}/stop",
    pathParams: ["id"],
    queryParams: [],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "campaigns.launch",
    recentSignIn: false,
  },
  stopPersonaResearch: {
    method: "POST",
    path: "/v1/personas/{id}/research/stop",
    pathParams: ["id"],
    queryParams: [],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "offers.update",
    recentSignIn: false,
  },
  suppressPerson: {
    method: "POST",
    path: "/v1/campaigns/do-not-contact/addresses",
    pathParams: [],
    queryParams: [],
    headerParams: [],
    body: true,
    successStatus: 200,
    permission: "campaigns.launch",
    recentSignIn: false,
  },
  syncMailbox: {
    method: "POST",
    path: "/v1/mailboxes/{id}/sync",
    pathParams: ["id"],
    queryParams: [],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "mailboxes.connect",
    recentSignIn: false,
  },
  takeBackAutoApprovals: {
    method: "POST",
    path: "/v1/auto-approval/take-back",
    pathParams: [],
    queryParams: [],
    headerParams: [],
    body: true,
    successStatus: 200,
    permission: "settings.update",
    recentSignIn: false,
  },
  takeNextTask: {
    method: "POST",
    path: "/v1/tasks/next",
    pathParams: [],
    queryParams: [],
    headerParams: [],
    body: true,
    successStatus: 200,
    permission: "offers.update",
    recentSignIn: false,
  },
  testWebhookEndpoint: {
    method: "POST",
    path: "/v1/webhook-endpoints/{id}/test",
    pathParams: ["id"],
    queryParams: [],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "settings.update",
    recentSignIn: false,
  },
  transferItems: {
    method: "POST",
    path: "/v1/ownership/transfers",
    pathParams: [],
    queryParams: [],
    headerParams: [],
    body: true,
    successStatus: 200,
    permission: "ownership.manage",
    recentSignIn: true,
  },
  trySiteSignal: {
    method: "POST",
    path: "/v1/site-signals/try",
    pathParams: [],
    queryParams: [],
    headerParams: [],
    body: true,
    successStatus: 200,
    permission: "offers.update",
    recentSignIn: false,
  },
  undoDraftApproval: {
    method: "POST",
    path: "/v1/drafts/{id}/undo",
    pathParams: ["id"],
    queryParams: [],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "drafts.approve",
    recentSignIn: false,
  },
  undoEmailGroup: {
    method: "POST",
    path: "/v1/email-groups/{id}/undo",
    pathParams: ["id"],
    queryParams: [],
    headerParams: [],
    body: false,
    successStatus: 202,
    permission: "drafts.approve",
    recentSignIn: false,
  },
  undoImport: {
    method: "POST",
    path: "/v1/imports/{id}/undo",
    pathParams: ["id"],
    queryParams: [],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "campaigns.launch",
    recentSignIn: false,
  },
  undoRejection: {
    method: "POST",
    path: "/v1/review/{contactId}/reject/undo",
    pathParams: ["contactId"],
    queryParams: [],
    headerParams: [],
    body: true,
    successStatus: 200,
    permission: "drafts.approve",
    recentSignIn: false,
  },
  undoWin: {
    method: "POST",
    path: "/v1/wins/{winId}/undo",
    pathParams: ["winId"],
    queryParams: [],
    headerParams: [],
    body: false,
    successStatus: 200,
    permission: "threads.label",
    recentSignIn: false,
  },
  updateAccountCommitment: {
    method: "PATCH",
    path: "/v1/companies/{id}/account/commitments/{commitmentId}",
    pathParams: ["id", "commitmentId"],
    queryParams: [],
    headerParams: [],
    body: true,
    successStatus: 200,
    permission: "threads.label",
    recentSignIn: false,
  },
  updateAccountNote: {
    method: "PATCH",
    path: "/v1/companies/{id}/account/notes/{noteId}",
    pathParams: ["id", "noteId"],
    queryParams: [],
    headerParams: [],
    body: true,
    successStatus: 200,
    permission: "threads.label",
    recentSignIn: false,
  },
  updateAttribute: {
    method: "PATCH",
    path: "/v1/attributes/{attributeId}",
    pathParams: ["attributeId"],
    queryParams: [],
    headerParams: [],
    body: true,
    successStatus: 200,
    permission: "settings.update",
    recentSignIn: false,
  },
  updateCampaign: {
    method: "PUT",
    path: "/v1/campaigns/{id}",
    pathParams: ["id"],
    queryParams: [],
    headerParams: [],
    body: true,
    successStatus: 200,
    permission: "campaigns.launch",
    recentSignIn: false,
  },
  updateContact: {
    method: "PATCH",
    path: "/v1/contacts/{id}",
    pathParams: ["id"],
    queryParams: [],
    headerParams: [],
    body: true,
    successStatus: 200,
    permission: "campaigns.launch",
    recentSignIn: false,
  },
  updateInstanceProviderApp: {
    method: "PATCH",
    path: "/v1/provider-apps/instance/{id}",
    pathParams: ["id"],
    queryParams: [],
    headerParams: [],
    body: true,
    successStatus: 200,
    permission: "instance_settings.update",
    recentSignIn: true,
  },
  updateInstanceSetting: {
    method: "PUT",
    path: "/v1/settings/{section}/instance",
    pathParams: ["section"],
    queryParams: [],
    headerParams: [],
    body: true,
    successStatus: 200,
    permission: "instance_settings.update",
    recentSignIn: false,
  },
  updateProviderApp: {
    method: "PATCH",
    path: "/v1/provider-apps/{id}",
    pathParams: ["id"],
    queryParams: [],
    headerParams: [],
    body: true,
    successStatus: 200,
    permission: "settings.update",
    recentSignIn: true,
  },
  updateSendingDomain: {
    method: "PATCH",
    path: "/v1/domains/{id}",
    pathParams: ["id"],
    queryParams: [],
    headerParams: [],
    body: true,
    successStatus: 200,
    permission: "settings.update",
    recentSignIn: false,
  },
  updateSetting: {
    method: "PUT",
    path: "/v1/settings/{section}",
    pathParams: ["section"],
    queryParams: [],
    headerParams: [],
    body: true,
    successStatus: 200,
    permission: "settings.update",
    recentSignIn: false,
  },
  updateSiteSignal: {
    method: "PATCH",
    path: "/v1/site-signals/{signalId}",
    pathParams: ["signalId"],
    queryParams: [],
    headerParams: [],
    body: true,
    successStatus: 200,
    permission: "offers.update",
    recentSignIn: false,
  },
  updateTrackingDomain: {
    method: "PATCH",
    path: "/v1/tracking-domains/{id}",
    pathParams: ["id"],
    queryParams: [],
    headerParams: [],
    body: true,
    successStatus: 200,
    permission: "settings.update",
    recentSignIn: false,
  },
  updateWebhookEndpoint: {
    method: "PATCH",
    path: "/v1/webhook-endpoints/{id}",
    pathParams: ["id"],
    queryParams: [],
    headerParams: [],
    body: true,
    successStatus: 200,
    permission: "settings.update",
    recentSignIn: false,
  },
  verifySetup: {
    method: "POST",
    path: "/v1/setup/verify",
    pathParams: [],
    queryParams: [],
    headerParams: [],
    body: true,
    successStatus: 200,
    permission: "public",
    recentSignIn: false,
  },
  verifySignIn: {
    method: "POST",
    path: "/v1/auth/verify",
    pathParams: [],
    queryParams: [],
    headerParams: [],
    body: true,
    successStatus: 200,
    permission: "public",
    recentSignIn: false,
  },
  writeFirstEmails: {
    method: "POST",
    path: "/v1/personas/{id}/new-people/first-emails",
    pathParams: ["id"],
    queryParams: [],
    headerParams: [],
    body: true,
    successStatus: 202,
    permission: "offers.update",
    recentSignIn: false,
  },
  writeSendingDomainRecords: {
    method: "POST",
    path: "/v1/domains/{id}/records",
    pathParams: ["id"],
    queryParams: [],
    headerParams: [],
    body: true,
    successStatus: 200,
    permission: "settings.update",
    recentSignIn: false,
  },
} as const satisfies Record<OperationId, OperationSpec>;
