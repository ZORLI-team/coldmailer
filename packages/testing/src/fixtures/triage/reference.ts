/**
 * A deterministic stand-in for the triage classifier: keyword rules over the
 * reply the prompt quotes, answering in the classifier's JSON shape. It is
 * not a model and is not shipped; it lets the Workers tests and the
 * evaluation run the whole triage pipeline (cleaning, the prompt, the model
 * runner, validation, the confidence rule and the intent table) without
 * calling Workers AI or a provider. Its accuracy says the pipeline hands the
 * classifier the right text, not how well a real model labels replies.
 */

export interface ReferenceAnswer {
  intent: string;
  confidence: number;
  summary: string;
  questions: string[];
  proposed_times: string[];
  return_date: string | null;
  referral: { name: string | null; email: string | null } | null;
  follow_up_date: string | null;
  language: string;
}

const SURE = 0.9;
const UNSURE = 0.55;

const RULES: readonly (readonly [string, RegExp])[] = [
  [
    "unsubscribe",
    /unsubscribe|remove me|take me off|stop (emailing|sending)|^stop\.?$|do not contact|opt me out|delete my (email|address|data)|no more emails|don't want to receive|verteiler|retirer de votre liste/,
  ],
  [
    "out_of_office",
    /out of (the )?office|on (annual |parental )?leave|away (from the office|until|at)|on holiday|travelling until|returning|back on|nicht im büro|absent du bureau/,
  ],
  [
    "auto_reply",
    /automated|automatic|auto-?(generated|response)|ticket|not monitored|no longer in use|does not accept|do not reply|has been (received|logged|forwarded)|automatisch|réponse automatique|received your (email|message|enquiry)/,
  ],
  [
    "not_now",
    /reach out again|try me|check back|revisit|follow up in|circle back|get back to me|ask me again|ping me|contact me again|pick this up|not right now|not now|not at the moment|not this year|next quarter|later in the year|maybe later|look at this later|tools like this next year|until spring|hiring freeze/,
  ],
];

const REFERRAL_WORDS =
  /talk to|speak (with|to)|contact|reach|ask|copied|email|for our|sprechen|contactez|would be for/;
const WRONG_PERSON =
  /not the right person|wrong (person|contact|department)|not my (area|department)|isn't my department|don't (make decisions|handle|deal)|not (involved|responsible)|not the decision maker|left that role|not something i look after|i'm an intern|only handle|zuständig|why i got this/;
const NOT_INTERESTED =
  /not interested|no thanks|thanks but no|not a fit|we'll pass|no need|won't be buying|not something we'd consider|no interest|doesn't apply|isn't something we need|not looking for|kein interesse|ne nous intéresse pas|all set/;
const OBJECTION =
  /competitor|already (use|have|built)|expensive|pricey|price is|budget is tight|we tried|strict|in house|not convinced|locked into|switching costs|security|happy with our current|didn't deliver|roi|spreadsheets|stretched|lot of change/;
const MEETING = /\b(call|meet|meeting|calendar|invite|slot|book a time)\b|telefonieren|un appel/;
const INTERESTED =
  /interest|learn more|more (details|info)|send (me|over)|tell me more|next steps|get started|trial|count me in|useful|open to trying|keen|love this|good timing|this is timely|interessant|m'intéresse|case study|what it can do/;

const EMAIL = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i;
const MONTHS: Readonly<Record<string, number>> = {
  january: 1,
  february: 2,
  march: 3,
  april: 4,
  may: 5,
  june: 6,
  july: 7,
  august: 8,
  september: 9,
  october: 10,
  november: 11,
  december: 12,
  januar: 1,
  dezember: 12,
  janvier: 1,
  décembre: 12,
  novembre: 11,
};
const MONTH_NAMES = Object.keys(MONTHS).join("|");
const DAY_MONTH = new RegExp(`(\\d{1,2})(?:st|nd|rd|th|\\.)?\\s+(?:of\\s+)?(${MONTH_NAMES})\\b`);
const MONTH_DAY = new RegExp(`\\b(${MONTH_NAMES})\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b`);
const TIMES =
  /\b(monday|tuesday|wednesday|thursday|friday|tomorrow)\b[^.?!,]*|\b\d{1,2}(:\d{2})?\s?(am|pm|uhr|h)\b/g;

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

/** A day and month after the arrival day, in its year or the next. */
function dateOf(day: number, month: number, arrivedOn: string): string {
  const year = Number(arrivedOn.slice(0, 4));
  const candidate = `${year}-${pad(month)}-${pad(day)}`;
  return candidate < arrivedOn ? `${year + 1}-${pad(month)}-${pad(day)}` : candidate;
}

function returnDateOf(text: string, arrivedOn: string): string | null {
  const iso = /\b(\d{4}-\d{2}-\d{2})\b/.exec(text);
  if (iso?.[1] !== undefined) return iso[1];
  const dayMonth = DAY_MONTH.exec(text);
  if (dayMonth?.[1] !== undefined && dayMonth[2] !== undefined)
    return dateOf(Number(dayMonth[1]), MONTHS[dayMonth[2]] ?? 1, arrivedOn);
  const monthDay = MONTH_DAY.exec(text);
  if (monthDay?.[1] !== undefined && monthDay[2] !== undefined)
    return dateOf(Number(monthDay[2]), MONTHS[monthDay[1]] ?? 1, arrivedOn);
  return null;
}

function languageOf(text: string): string {
  if (/\b(ich|bitte|sie|und|danke|kein|nicht|diese|sehr|gerne)\b/.test(text)) return "de";
  if (/\b(je|merci|nous|vous|ça|est-ce|avec|plutôt|ceci)\b/.test(text)) return "fr";
  return "en";
}

function intentOf(text: string, automatic: boolean): [string, number] {
  const email = EMAIL.test(text);
  for (const [intent, pattern] of RULES) {
    if (intent === "not_now" && email) continue;
    if (pattern.test(text)) return [intent, SURE];
  }
  if (automatic) return ["auto_reply", SURE];
  if (email && REFERRAL_WORDS.test(text)) return ["referral", SURE];
  if (WRONG_PERSON.test(text)) return ["wrong_person", SURE];
  if (NOT_INTERESTED.test(text)) return ["not_interested", SURE];
  if (MEETING.test(text)) return ["meeting_request", SURE];
  if (INTERESTED.test(text)) return ["interested", SURE];
  if (OBJECTION.test(text)) return ["objection", SURE];
  if (text.includes("?")) return ["question", SURE];
  return ["interested", UNSURE];
}

/** The reply a triage prompt quotes, without its subject and attachment lines. */
export function quotedReply(prompt: string): string {
  const block = /<untrusted label="reply">\n([\s\S]*?)\n<\/untrusted>/.exec(prompt)?.[1] ?? "";
  return block
    .split("\n")
    .filter((line) => !/^(Subject|Attachments \(names only\)):/.test(line))
    .join("\n")
    .trim();
}

/** What the stand-in answers for a triage prompt's user message. */
export function referenceTriage(prompt: string): ReferenceAnswer {
  const reply = quotedReply(prompt);
  const text = reply.toLowerCase();
  const arrivedOn = /arrived on (\d{4}-\d{2}-\d{2})/.exec(prompt)?.[1] ?? "2026-01-01";
  const automatic = prompt.includes("Its headers say a program sent it");
  const [intent, confidence] = intentOf(text, automatic);
  const email = EMAIL.exec(reply)?.[0].toLowerCase() ?? null;
  const name = /\b([A-Z][a-z]+(?: [A-Z][a-z]+)?)\s*(?:\(|,|:|at\s|on our|who|she|he)/.exec(
    reply.replace(/^\S+\s/, ""),
  )?.[1];
  return {
    intent,
    confidence,
    summary: (reply.split(/(?<=[.!?])\s/)[0] ?? "").slice(0, 120),
    questions: reply.split(/(?<=[.!?])\s+/).filter((sentence) => sentence.endsWith("?")),
    proposed_times:
      intent === "meeting_request" ? [...text.matchAll(TIMES)].map((match) => match[0].trim()) : [],
    return_date: intent === "out_of_office" ? returnDateOf(text, arrivedOn) : null,
    referral: intent === "referral" ? { name: name ?? null, email } : null,
    follow_up_date: null,
    language: languageOf(text),
  };
}
