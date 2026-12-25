/**
 * `buildDemoData()`: the running example with ids and links filled in. Pure
 * and deterministic: the same sender gives the same data, ids included, on
 * every run, so seeding twice changes nothing and screenshots stay stable.
 */
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import { createIdFactory, type IdFactory } from "@ce/core/ids";
import { MS_PER_DAY } from "@ce/core/time";
import { COMPANIES, CONTACTS, type CompanyKey } from "./companies.ts";
import { OFFER, PERSONA } from "./offer.ts";
import { THREADS } from "./threads.ts";
import type { DemoCompany, DemoContact, DemoData, DemoPerson, DemoThread } from "./types.ts";

/** When the demo's ids say they were made: the day the research was saved. */
export const DEMO_EPOCH = Date.UTC(2026, 9, 30);

/**
 * The example as of `now`: every message moved by one amount so the newest
 * is a day old, as the enrolments, counters and resume times the writers
 * work out from `now` are. Without it the inbox kept its fixed dates while
 * the rest moved with the clock, so the two told different stories.
 */
export function demoDataAt(data: DemoData, now: number): DemoData {
  const times = data.threads.flatMap((thread) =>
    thread.messages.map((message) => Date.parse(message.sentAt)),
  );
  const newest = Math.max(...times);
  const shift = Number.isFinite(newest) ? now - MS_PER_DAY - newest : 0;
  if (shift <= 0) return data;
  return {
    ...data,
    threads: data.threads.map((thread) => ({
      ...thread,
      messages: thread.messages.map((message) => ({
        ...message,
        sentAt: new Date(Date.parse(message.sentAt) + shift).toISOString(),
      })),
    })),
  };
}

/** The person the demo mail is from when none is given: the fake BuildBase's founder. */
export const DEMO_SENDER: DemoPerson = { name: "Fran Founder", email: "founder@example.com" };

/** Ids that read like real ones and come out the same on every run. */
export function demoIdFactory(): IdFactory {
  return createIdFactory({
    now: () => DEMO_EPOCH,
    random: (bytes) => {
      bytes.forEach((_, index) => {
        bytes[index] = index;
      });
    },
  });
}

export interface BuildDemoOptions {
  sender?: DemoPerson;
}

function firstName(person: DemoPerson): string {
  return person.name.split(" ")[0] ?? person.name;
}

function lookup<Key, Value>(map: ReadonlyMap<Key, Value>, key: Key): Value {
  const value = map.get(key);
  // The example's own keys: a miss is a typo in this folder, caught by its tests.
  if (value === undefined)
    throw new AppError(CORE_ERRORS.unexpected, {
      message: `The demo example has no "${String(key)}".`,
    });
  return value;
}

export function buildDemoData(options: BuildDemoOptions = {}): DemoData {
  const sender = options.sender ?? DEMO_SENDER;
  const newId = demoIdFactory();
  const offer = { id: newId("ofr"), ...OFFER };
  const persona = { id: newId("prs"), offerId: offer.id, ...PERSONA };

  const companyByKey = new Map<CompanyKey, DemoCompany>();
  for (const { key, ...company } of COMPANIES)
    companyByKey.set(key, { id: newId("co"), ...company });

  const contactByKey = new Map<string, DemoContact>();
  for (const { key, company, ...contact } of CONTACTS)
    contactByKey.set(key, {
      id: newId("ct"),
      companyId: lookup(companyByKey, company).id,
      ...contact,
    });

  const threads: DemoThread[] = THREADS.map((thread) => {
    const contact = lookup(contactByKey, thread.contact);
    const prospect = { name: contact.name, email: contact.email };
    const name = firstName(sender);
    return {
      id: newId("thr"),
      companyId: contact.companyId,
      contactId: contact.id,
      subject: thread.subject,
      intent: thread.intent,
      confidence: thread.confidence,
      summary: thread.summary,
      messages: [
        {
          id: newId("msg"),
          direction: "outbound",
          from: sender,
          to: prospect,
          sentAt: thread.sentAt,
          body: thread.firstEmail(name),
        },
        {
          id: newId("msg"),
          direction: "inbound",
          from: prospect,
          to: sender,
          sentAt: thread.repliedAt,
          body: thread.reply(name),
        },
      ],
    };
  });

  return {
    sender,
    offer,
    persona,
    companies: [...companyByKey.values()],
    contacts: [...contactByKey.values()],
    threads,
  };
}
