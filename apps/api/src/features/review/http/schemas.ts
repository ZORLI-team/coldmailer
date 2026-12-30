/** Request and answer schemas of `/v1/review` and a persona's calibration (F-041). */
import { FIT_SCORE_MAX, PERSONA_PROPOSAL_KEY_MAX_CHARACTERS } from "@ce/core/constants";
import { FIRST_EMAIL_REASONS, type FirstEmailReason } from "@ce/core/tasks";
import { type IdPrefix, idPattern } from "@ce/core/ids";
import { z } from "@hono/zod-openapi";
import { REFUSAL_REASONS } from "../../contacts/index.ts";
import { CALIBRATION_MARKS, REJECT_REASONS } from "../events.ts";
import { PROPOSAL_KINDS } from "../proposals/propose.ts";
import { followUpsSchema } from "./follow-up-schema.ts";
import { listAnswer, listQuery, itemFields } from "../../../http/lists/index.ts";
import { REVIEW } from "../store.ts";
import { AUTO_CHECKS } from "../auto/conditions.ts";

export const id = (prefix: IdPrefix) => z.string().regex(idPattern(prefix));

export const contactParamsSchema = z.object({ contactId: id("ct") });
export const itemQuerySchema = z.object({
  runId: id("cor").optional().openapi({
    description:
      "The `runId` of the queue's row, for someone who has an email for each of two personas; left out, the newest that waits for a decision.",
  }),
  campaignId: id("cmp").optional().openapi({
    description:
      "Shows the email as this campaign words it; left out, the campaign an approval would use.",
  }),
});
export const personaParamsSchema = z.object({ id: id("prs") });
export const markParamsSchema = z.object({ id: id("prs"), companyId: id("co") });

const addressSchema = z
  .object({
    address: z.string(),
    status: z.enum(["valid", "risky", "invalid", "unchecked"]).openapi({
      description:
        "What the last check found. `valid` may be enrolled; it does not mean that the mailbox exists.",
    }),
    reason: z.string().openapi({
      description:
        "The check that decided the status. `imported`: a person gave the address and its domain accepts mail; nobody checked that the mailbox exists. `given_by_agent`: an agent gave it and no person has confirmed it. `pattern_match`: made from the company's address pattern, not checked either.",
    }),
    source: z.enum(["page", "pattern", "finder", "import", "agent", "referral"]),
    foundWith: z.string().nullable().openapi({
      description:
        "The tool an agent says gave it the address, such as Hunter, until a person confirms it; null otherwise.",
    }),
    checkedAt: z.number().int(),
  })
  .nullable()
  .openapi({
    description: "The contact's address and its last check, or null when none is known.",
  });

const angleStatus = z.enum(["ready", "flagged"]).openapi({
  description: "`ready`: every check passed. `flagged`: a check failed; edit it before approving.",
});

export const queueItemSchema = z
  .object({
    contactId: z.string(),
    companyId: z.string(),
    runId: z.string(),
    personaId: z.string(),
    personaName: z.string().nullable(),
    companyName: z.string(),
    contactName: z.string().nullable(),
    title: z.string().nullable(),
    email: addressSchema,
    score: z.number().int().min(0).max(FIT_SCORE_MAX).nullable(),
    status: angleStatus,
  })
  .openapi("ReviewQueueItem");

export const queuePageSchema = listAnswer("ReviewQueue", queueItemSchema, z.number().int());

export const QUEUE_FIELDS = itemFields(queueItemSchema, { always: ["contactId", "runId"] });
export const queueQuerySchema = z.object(listQuery(REVIEW, QUEUE_FIELDS));

export const decisionSchema = z
  .object({
    decision: z.enum(["approved", "rejected"]),
    reason: z.enum(REJECT_REASONS).nullable(),
    edited: z.boolean(),
    automatic: z.boolean().openapi({
      description: "Approved by the workspace's checklist, without a person reading it (CR-241).",
    }),
    sequenceId: z.string().nullable(),
    enrollmentId: z.string().nullable(),
    reviewedBy: z.string(),
    reviewedAt: z.number().int(),
  })
  .openapi("ReviewDecision");

const sourceSchema = z.object({
  quote: z.string().openapi({ description: "The stored words, exactly as saved." }),
  kind: z.enum(["evidence", "offer"]),
  pageTitle: z.string().nullable(),
  url: z.string().nullable(),
});

export const reviewItemSchema = z
  .object({
    contactId: z.string(),
    companyId: z.string(),
    runId: z.string(),
    personaId: z.string(),
    personaVersion: z.number().int(),
    personaName: z.string().nullable(),
    status: angleStatus,
    flagReason: z.string().nullable(),
    failedChecks: z.array(z.object({ check: z.string(), detail: z.string() })),
    attemptChecks: z.array(z.array(z.object({ check: z.string(), detail: z.string() }))).openapi({
      description:
        "What each try at writing the email failed, in order: an empty list for a try that passed. Empty for an email written before this was kept.",
    }),
    company: z.object({
      name: z.string(),
      domain: z.string().nullable(),
      brief: z.string().nullable(),
    }),
    fit: z
      .object({
        score: z.number().int().nullable(),
        threshold: z.number().int(),
        reason: z.string(),
        status: z.enum(["accepted", "rejected", "unscored"]),
      })
      .nullable(),
    contact: z.object({
      name: z.string().nullable(),
      title: z.string().nullable(),
      timeZone: z.string().nullable(),
      email: addressSchema,
      refusal: z.enum(REFUSAL_REASONS).nullable().openapi({
        description:
          "Why an approval would be refused for the address now (`review.not_enrollable`, with the same reason), or null. `not_checked`: there is no checked address. `invalid`: it cannot receive email. `unchecked`: its domain did not answer. `risky` and `free_mail`: the workspace's `contact_finding` settings leave those out.",
      }),
    }),
    useCase: z.string().nullable(),
    pain: z.string().nullable(),
    sells: z.boolean().openapi({
      description:
        "Whether its offer sells. When it wants something else (CR-254), `pain` says why it matters to them.",
    }),
    whyNow: z
      .enum(Object.keys(FIRST_EMAIL_REASONS) as [FirstEmailReason, ...FirstEmailReason[]])
      .nullable()
      .openapi({ description: "Why the agent says to write now; null when it was not asked." }),
    doubt: z.string().nullable().openapi({
      description: "What the agent says speaks against writing to them now.",
    }),
    writtenAt: z.number().int().openapi({
      description: "When the email was written, or written again. Approving names it.",
    }),
    aiSlots: z.array(z.string()).openapi({
      description:
        "The first email's slots (the parts written for this person), in order, then those of its follow-ups.",
    }),
    slots: z.record(z.string(), z.string()),
    edit: z
      .object({ by: z.string(), byAgent: z.boolean(), at: z.number().int() })
      .nullable()
      .openapi({
        description:
          "Who changed the email since it was written and when, `byAgent` when their agent did; null when no one has. Approving names its `at`.",
      }),
    email: z.object({ subject: z.string(), body: z.string() }).nullable().openapi({
      description:
        "The email as the campaign in `sentBy` sends it, before its signature and footer; as it was written when no campaign does.",
    }),
    followUps: followUpsSchema,
    sentBy: z
      .object({
        campaignId: z.string(),
        name: z.string(),
        otherSubjects: z.array(z.string()).openapi({
          description: "The campaign's other subject lines, when it tests more than one.",
        }),
      })
      .nullable()
      .openapi({
        description:
          "The campaign whose first email this is; null when none targets the persona yet.",
      }),
    claims: z.array(
      z.object({
        number: z.number().int(),
        text: z.string(),
        about: z.enum(["prospect", "product"]),
        sources: z.array(sourceSchema),
      }),
    ),
    skipped: z.string().nullable().openapi({
      description:
        "Why an agent asked to write this email again would not, in its words; null when none refused.",
    }),
    autoApproval: z
      .object({
        missed: z.array(z.enum(AUTO_CHECKS)).openapi({
          description:
            "The items of the checklist this email does not meet, so it waits for a person; empty when it is about to be approved.",
        }),
      })
      .nullable()
      .openapi({
        description:
          "How the email stands against the workspace's checklist for automatic approval; null while that is off, or once the email is decided.",
      }),
    review: decisionSchema.nullable(),
  })
  .openapi("ReviewItem");

export const undoneSchema = z
  .object({ contactId: z.string(), runId: z.string() })
  .openapi("UndoneRejection");

export const markSchema = z
  .strictObject({ mark: z.enum(CALIBRATION_MARKS) })
  .openapi("CalibrationMarkInput");

export const proposalKeySchema = z
  .strictObject({ key: z.string().min(1).max(PERSONA_PROPOSAL_KEY_MAX_CHARACTERS) })
  .openapi("PersonaProposalKey");

export const calibrationSchema = z
  .object({
    personaId: z.string(),
    personaVersion: z.number().int().openapi({ description: "The persona's current version." }),
    calibration: z
      .object({
        personaVersion: z.number().int(),
        startedAt: z.number().int(),
        rated: z.number().int(),
        sample: z.array(
          z.object({
            companyId: z.string(),
            name: z.string(),
            domain: z.string().nullable(),
            research: z
              .enum(["running", "waiting", "completed", "thin", "failed", "stopped"])
              .nullable(),
            brief: z.string().nullable(),
            fit: z
              .object({
                status: z.enum(["accepted", "rejected", "unscored"]),
                score: z.number().int().nullable(),
                reason: z.string(),
              })
              .nullable(),
            mark: z.enum(CALIBRATION_MARKS).nullable(),
          }),
        ),
      })
      .nullable(),
    proposals: z.array(
      z.object({
        key: z.string(),
        kind: z.enum(PROPOSAL_KINDS),
        value: z.union([z.string(), z.number()]),
        signals: z.number().int(),
      }),
    ),
  })
  .openapi("Calibration");

export const appliedSchema = z
  .object({ version: z.number().int().openapi({ description: "The persona's new version." }) })
  .openapi("PersonaProposalApplied");
