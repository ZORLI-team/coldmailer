/**
 * The shared template library of the running example (F-035; T-079): the
 * persona and sequence templates an instance's BuildBase organisation keeps
 * in its `persona-templates` and `sequence-templates` Collections, put in the
 * fake BuildBase by `seedDemo()`, so `pnpm dev` and the screenshots can start
 * a persona or a sequence from a template. Two industries' playbooks: the
 * example's agencies, and the bookkeeping firms that bill for them. Each
 * record is what an admin would enter in the BuildBase console: `name`,
 * `description`, `industry` and `content` (an object, or the same as JSON
 * text), in the shapes the personas and sequences APIs take.
 */
import type { FakeBuildBase } from "../../buildbase/index.ts";

export const PERSONA_TEMPLATES_COLLECTION = "persona-templates";
export const SEQUENCE_TEMPLATES_COLLECTION = "sequence-templates";

/** The companies part of a persona template, sized by staff from `[smallest, largest]`. */
function companies(
  industries: string[],
  staff: readonly [number, number],
  locations: string[],
  why: string,
) {
  const [smallest, largest] = staff;
  return { industries, employeesMin: smallest, employeesMax: largest, locations, why };
}

/** One email of a sequence template, sent `wait` days after the one before. */
function email(wait: number, body: string, subject?: string) {
  return subject === undefined ? { delayDays: wait, body } : { delayDays: wait, subject, body };
}

const AGENCIES = "Marketing agencies";
const BOOKKEEPING = "Bookkeeping";

export const DEMO_PERSONA_TEMPLATES: readonly Record<string, unknown>[] = [
  {
    name: "Agency finance lead",
    description: "Finance and operations leads at agencies that bill clients a monthly retainer.",
    industry: AGENCIES,
    content: {
      titles: {
        values: ["Head of Finance", "Finance Manager", "Operations Director", "Founder"],
        why: "In agencies this size, billing sits with finance or operations, or the founder.",
      },
      seniority: { values: ["founder", "head", "manager"], why: "Someone who owns billing." },
      companies: companies(
        [AGENCIES, "Design studios"],
        [20, 200],
        ["US", "UK"],
        "Monthly retainers mean many small invoices and no collections team.",
      ),
      signals: {
        values: ["Hiring for accounts receivable or billing"],
        why: "A billing hire means reminders are sent by hand today.",
      },
      pains: { values: ["Chasing late invoices by hand"] },
      disqualifiers: { values: ["Fewer than 10 staff"], why: "Too few invoices to matter." },
      research: { pages: ["Careers page", "Services page"], why: "Job ads show a billing hire." },
    },
  },
  {
    name: "Founder-led studio",
    description: "Small design and brand studios where the founder still sends the invoices.",
    industry: AGENCIES,
    content: {
      titles: { values: ["Founder", "Managing Director"], why: "The founder runs billing." },
      seniority: { values: ["founder", "c_level"], why: "Nobody else owns cash flow yet." },
      companies: companies(
        ["Design studios", "Brand studios"],
        [5, 30],
        ["UK", "Ireland"],
        "Below about 30 people there is no finance hire.",
      ),
      pains: { values: ["Evenings spent on overdue invoices"] },
    },
  },
  {
    name: "Bookkeeping firm partner",
    description: "Partners at bookkeeping firms that run billing for several small clients.",
    industry: BOOKKEEPING,
    content: JSON.stringify({
      titles: { values: ["Partner", "Practice Manager"], why: "They choose the firm's tools." },
      seniority: { values: ["founder", "director"], why: null },
      companies: companies(
        ["Bookkeeping", "Accounting services"],
        [5, 80],
        ["US"],
        "One firm sends reminders for many clients.",
      ),
      keywords: { values: ["Xero partner", "QuickBooks ProAdvisor"] },
    }),
  },
];

export const DEMO_SEQUENCE_TEMPLATES: readonly Record<string, unknown>[] = [
  {
    name: "Invoice reminders, three touches",
    description: "A first email with an opener from research, then two short follow-ups.",
    industry: AGENCIES,
    content: {
      steps: [
        email(
          0,
          "Hi {{first_name}},\n\n{{ai:opener}}\n\nIf payment reminders are part of that, InvoiceBot can take them off the list: it sends them from your accounting tool and stops each one the moment a client pays.\n\nWorth a 15-minute look next week?",
          "Late invoices at {{company}}",
        ),
        email(
          3,
          "Hi {{first_name}}, a short nudge on my note above. Agencies like yours usually get paid about a week sooner. Would that help?",
        ),
        email(
          7,
          "Last one from me, {{first_name}}. If reminders are not a problem at {{company}}, I will leave it there.",
        ),
      ],
    },
  },
  {
    name: "Practice partners, two touches",
    description: "One email about clients' late payments and one closing note.",
    industry: BOOKKEEPING,
    content: JSON.stringify({
      steps: [
        email(
          0,
          "Hi {{first_name}},\n\n{{ai:opener}}\n\nInvoiceBot sends payment reminders for each client from their own Xero or QuickBooks, and stops when they pay. Would it save your team time?",
          "Reminders for {{company}}'s clients",
        ),
        email(
          5,
          "Hi {{first_name}}, closing the loop on my note. Happy to send a two-minute video instead.",
        ),
      ],
    }),
  },
];

/** Puts the demo templates in the fake BuildBase's two library Collections. */
export function stockDemoLibrary(fake: FakeBuildBase): void {
  fake.setCollection(PERSONA_TEMPLATES_COLLECTION, [...DEMO_PERSONA_TEMPLATES]);
  fake.setCollection(SEQUENCE_TEMPLATES_COLLECTION, [...DEMO_SEQUENCE_TEMPLATES]);
}
