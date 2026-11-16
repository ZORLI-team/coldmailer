/**
 * Contact finding for one company (F-039), as a step of its research run
 * (`find contacts` in `workflows/research/steps.ts`, before `save`):
 *
 * 1. the people on the company's saved pages (the R2 copies research
 *    stored), matching the persona, within MAX_CONTACTS_PER_COMPANY
 *    (AC-F039-1);
 * 2. an address for each new person, and for each person the company has
 *    without one: the one their page shows, else the one the domain's
 *    learned pattern makes, else the workspace's finder when it has one
 *    ready (AC-F039-1, AC-F039-2);
 * 3. the checks for those addresses, for the company's known addresses
 *    never checked, and for any whose checks are older than
 *    REVERIFY_EMAIL_AFTER_DAYS (AC-F039-2, AC-F039-4);
 * 4. the new people, the addresses they get (not an invalid one, nor one
 *    another person has) and every check's row, in one batch.
 *
 * A step run again finds the same people by name and rewrites the same
 * rows, so it adds no one twice.
 */
import { toAppError } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import type { Logger } from "@ce/core/logger";
import { and, companies, eq, personaVersions, type ResearchPage } from "@ce/db";
import { memoizedMx } from "../checks/mx.ts";
import type { CheckDeps } from "../checks/run.ts";
import {
  orNone,
  readyFinder,
  readyVerifier,
  type ReadyFinder,
  type ReadyVerifier,
} from "../providers/providers.ts";
import { contactFindingSection } from "../providers/section.ts";
import { emailsOfCompany, isStale, peopleOfCompany } from "../store.ts";
import { learnedFor, pickPeople, type ReadPage } from "./choose.ts";
import { nameParts } from "./names.ts";
import { addressFor, type LearnedPattern } from "./patterns.ts";
import { readPage } from "./people.ts";
import { save, type FindContext, type FindInput, type FindSummary, type Target } from "./save.ts";

export {
  CONTACT_FINDING_ACTOR,
  type FindContext,
  type FindInput,
  type FindSummary,
} from "./save.ts";

const NONE: FindSummary = Object.freeze({ peopleAdded: 0, checked: 0, valid: 0 });

async function savedPages(
  cache: FindContext["pages"],
  pages: readonly ResearchPage[],
  domain: string,
) {
  const read: ReadPage[] = [];
  for (const page of pages) {
    if (page.outcome !== "read") continue;
    const stored = await cache.stored(page.address);
    if (stored !== null) read.push({ url: stored.url, reading: readPage(stored.html, domain) });
  }
  return read;
}

async function addressOf(
  person: { name: string; address: string | null; page: string | null },
  domain: string,
  learned: LearnedPattern | null,
  finder: () => Promise<ReadyFinder | null>,
  logger: Logger,
): Promise<Pick<Target, "address" | "source" | "detail"> | null> {
  if (person.address !== null)
    return { address: person.address, source: "page", detail: person.page };
  const parts = nameParts(person.name);
  if (parts === null) return null;
  const made = learned === null ? null : addressFor(learned.pattern, parts, domain);
  if (made !== null && learned !== null)
    return { address: made, source: "pattern", detail: learned.pattern };
  const ready = await finder();
  if (ready === null) return null;
  try {
    const found = await ready.adapter.find({
      domain,
      firstName: parts.first,
      lastName: parts.last,
      fullName: parts.full,
    });
    return found === null
      ? null
      : { address: found.address, source: "finder", detail: ready.provider };
  } catch (error) {
    logger.warn("finder did not answer", {
      provider: ready.provider,
      code: toAppError(error).code,
    });
    return null;
  }
}

function once<Value>(make: () => Promise<Value>): () => Promise<Value> {
  let made: Promise<Value> | null = null;
  return () => (made ??= make());
}

export async function findContacts(
  context: FindContext,
  input: FindInput,
  pages: readonly ResearchPage[],
): Promise<FindSummary> {
  const { runtime, logger } = context;
  const workspace = runtime.db.forWorkspace(input.workspaceId);
  const [company] = await workspace.select(companies, {
    where: eq(companies.id, input.companyId),
    limit: 1,
  });
  const [version] = await workspace.select(personaVersions, {
    where: and(
      eq(personaVersions.personaId, input.personaId),
      eq(personaVersions.version, input.personaVersion),
    ),
    limit: 1,
  });
  if (company === undefined || version === undefined) return NONE;
  const { domain } = company;
  const settings = await context.account.settings.value(contactFindingSection);
  const known = await peopleOfCompany(workspace, input.companyId);
  const rows = new Map(
    (await emailsOfCompany(workspace, input.companyId)).map((row) => [row.address, row]),
  );
  const read = await savedPages(context.pages, pages, domain);
  const learned = learnedFor(domain, read, known);
  const picked = pickPeople(read, known, {
    titles: version.titles.values,
    seniority: version.seniority.values,
  });
  const finder = once(() => orNone(() => readyFinder(context.account, settings), logger));

  const targets: Target[] = [];
  const wanting = [
    ...picked.map((person) => ({ contactId: null, ...person, page: person.page })),
    ...known.flatMap((person) =>
      person.email === null && person.name !== null
        ? [
            {
              contactId: person.id as Id<"ct">,
              name: person.name,
              title: person.title,
              address: null,
              page: null,
            },
          ]
        : [],
    ),
  ];
  for (const person of wanting) {
    const found = await addressOf(person, domain, learned, finder, logger);
    if (found !== null)
      targets.push({
        contactId: person.contactId,
        name: person.name,
        title: person.title,
        ...found,
      });
  }
  // Known addresses never checked, or checked too long ago, are checked again with their source.
  const now = runtime.now();
  const recheck = known.flatMap((person) => {
    if (person.email === null) return [];
    const row = rows.get(person.email);
    if (row !== undefined && !isStale(row, now)) return [];
    return [
      { person, source: row?.source ?? ("import" as const), detail: row?.sourceDetail ?? null },
    ];
  });
  const deps: CheckDeps = {
    mx: memoizedMx(context.resolver),
    verifier: once<ReadyVerifier | null>(() =>
      orNone(() => readyVerifier(context.account, settings), logger),
    ),
    logger,
  };
  return await save(context, input, { known, rows, learned, targets, recheck, deps });
}
