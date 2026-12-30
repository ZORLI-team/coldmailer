/**
 * The starter templates (CR-163): what the library offers while the
 * organisation's BuildBase has none of its own, so a new instance never
 * opens an empty library. They name no product and make no claim: a persona
 * says who usually owns a kind of problem, and a sequence's first email is
 * the one the angle writer fills (`DEFAULT_FIRST_EMAIL`), so the email a
 * person reviews is the email that is sent. They are records in the shape
 * BuildBase keeps, checked by the same schemas (`model.ts`). Once BuildBase
 * holds a template of a kind, only the organisation's are offered.
 */
import type { CollectionItem } from "../../platform/buildbase/index.ts";
import { DEFAULT_FIRST_EMAIL } from "../angles/template.ts";
import type { TemplateKind } from "./model.ts";
import { GOAL_PERSONAS } from "./starters-goals.ts";

const part = (values: string[], why: string | null = null) => ({ values, why });

/** How many people the companies have, as a template's content names it. */
const staff = (from: number, to: number, why?: string) => ({
  employeesMin: from,
  employeesMax: to,
  ...(why === undefined ? {} : { why }),
});

const persona = (
  id: string,
  name: string,
  description: string,
  content: Record<string, unknown>,
): CollectionItem => ({ id, data: { name, description, content } });

const PERSONAS: readonly CollectionItem[] = [
  persona(
    "starter-founder",
    "Founder of a small company",
    "Companies small enough that the founder still chooses and pays for every tool.",
    {
      titles: part(
        ["Founder", "Co-founder", "CEO", "Managing Director"],
        "Below about 30 people the founder decides, and no one has to be convinced first.",
      ),
      seniority: part(["founder", "c_level"]),
      companies: staff(2, 30, "Bigger companies hand the decision to a head of department."),
      signals: part(["Hiring for a first role in a team", "Announced a launch or new funding"]),
      disqualifiers: part(["Part of a larger group that buys centrally"]),
      research: { pages: ["About page", "Careers page"], why: "They show size and what is next." },
    },
  ),
  persona(
    "starter-sales-lead",
    "Head of sales",
    "Sales leaders at companies with a team of their own to keep busy.",
    {
      titles: part(
        ["Head of Sales", "VP Sales", "Sales Director", "Chief Revenue Officer"],
        "They own the number, the team and the tools it uses.",
      ),
      seniority: part(["c_level", "vice_president", "director", "head"]),
      companies: staff(
        20,
        500,
        "Large enough for a sales team, small enough that its head still picks the tools.",
      ),
      signals: part(
        ["Hiring sales development or account executives", "Opening a new market"],
        "A growing sales team feels its gaps first.",
      ),
      disqualifiers: part(["Sells only through resellers"]),
      research: { pages: ["Careers page", "Customers page"], why: "They show how it sells." },
    },
  ),
  persona(
    "starter-marketing-lead",
    "Head of marketing",
    "Marketing leaders who answer for demand and the website.",
    {
      titles: part(
        ["Head of Marketing", "Marketing Director", "VP Marketing", "Head of Growth"],
        "They hold the budget for campaigns, content and the site.",
      ),
      seniority: part(["c_level", "vice_president", "director", "head"]),
      companies: staff(20, 500),
      signals: part(["Runs paid ads", "Hiring for marketing or content", "Launched a new site"]),
      disqualifiers: part(["Marketing is run by an outside agency only"]),
      research: { pages: ["Home page", "Blog", "Careers page"] },
    },
  ),
  persona(
    "starter-operations-lead",
    "Operations or finance lead",
    "Whoever keeps the back office running: processes, billing and suppliers.",
    {
      titles: part(
        ["Head of Operations", "Operations Manager", "Finance Manager", "Head of Finance", "COO"],
        "In mid-size companies one of these owns the work that is still done by hand.",
      ),
      seniority: part(["c_level", "director", "head", "manager"]),
      companies: staff(20, 300),
      signals: part(
        ["Hiring for administrative or billing work", "Opened another office"],
        "A new hire for manual work says the work has outgrown the team.",
      ),
      disqualifiers: part(["Runs its back office through a parent company"]),
      research: { pages: ["Careers page", "About page"], why: "Job ads name the manual work." },
    },
  ),
  persona(
    "starter-engineering-lead",
    "Head of engineering",
    "Technical leaders at companies that build their own software.",
    {
      titles: part(
        ["CTO", "VP Engineering", "Head of Engineering", "Engineering Manager"],
        "They choose what the team builds with and what it buys.",
      ),
      seniority: part(["c_level", "vice_president", "director", "head", "manager"]),
      companies: staff(10, 500),
      signals: part(["Hiring engineers", "Publishes an API or developer docs"]),
      disqualifiers: part(["Has no software team of its own"]),
      research: { pages: ["Careers page", "Documentation", "Engineering blog"] },
    },
  ),
];

/** A sequence's step, sent `days` after the one before it. */
const after = <Email extends object>(days: number, email: Email) => ({ delayDays: days, ...email });
const FIRST = after(0, DEFAULT_FIRST_EMAIL);
const NUDGE =
  "Hi {{first_name}}, a short nudge on my note above in case it slipped past. Is this something you look after at {{company}}?";
const RIGHT_PERSON =
  "Hi {{first_name}}, if someone else at {{company}} looks after this, could you point me to them? If the timing is wrong, tell me when suits and I will write then.";
const CLOSING =
  "Last one from me, {{first_name}}. If this is not a priority at {{company}} right now, no reply needed and I will leave it there.";

const sequence = (
  id: string,
  name: string,
  description: string,
  followUps: readonly { delayDays: number; body: string }[],
): CollectionItem => ({
  id,
  data: { name, description, content: { steps: [FIRST, ...followUps] } },
});

const written = (slot: string) => `Hi {{first_name}},\n\n{{ai:${slot}}}`;

const SEQUENCES: readonly CollectionItem[] = [
  sequence(
    "starter-written-for-each",
    "Three emails, each written for the person",
    "Your agent writes the first email and both follow-ups from research, and you approve them together.",
    [after(3, { body: written("follow_up_1") }), after(7, { body: written("follow_up_2") })],
  ),
  sequence(
    "starter-three-touches",
    "Three touches over ten days",
    "A first email written from research, one nudge and a closing note. A good place to start.",
    [after(3, { body: NUDGE }), after(7, { body: CLOSING })],
  ),
  sequence(
    "starter-two-touches",
    "Two touches in a week",
    "A first email written from research and one follow-up, for a small list you know well.",
    [after(5, { body: RIGHT_PERSON })],
  ),
  sequence(
    "starter-four-touches",
    "Four touches over three weeks",
    "For people who are slow to answer: a nudge, a request for the right person, then a close.",
    [after(3, { body: NUDGE }), after(7, { body: RIGHT_PERSON }), after(10, { body: CLOSING })],
  ),
  sequence(
    "starter-one-email",
    "One email, no follow-up",
    "A single email written from research, to try a message before a longer sequence.",
    [],
  ),
];

/** The starter templates by kind, as BuildBase would answer them. */
export const STARTER_TEMPLATES: Readonly<Record<TemplateKind, readonly CollectionItem[]>> =
  Object.freeze({ persona: [...PERSONAS, ...GOAL_PERSONAS], sequence: SEQUENCES });
