/**
 * The shared template library (AC-F035-1): persona and sequence templates
 * read from the organisation's BuildBase Collections with the facade's
 * server client, which caches every read (`platform/buildbase/collections.ts`).
 * At most TEMPLATE_LIBRARY_ITEMS_MAX templates of a kind are offered, in
 * BuildBase's order. A record that fails its check is left out of the list
 * and counted, so an admin can fix it; asked for by id, it answers 422.
 * While BuildBase has no record of a kind, the starter templates stand in
 * (`starters.ts`, CR-163).
 */
import { TEMPLATE_LIBRARY_ITEMS_MAX } from "@ce/core/constants";
import { AppError } from "@ce/core/errors";
import type { CollectionsReader } from "../../platform/buildbase/index.ts";
import { TEMPLATE_LIBRARY_ERRORS } from "./errors.ts";
import {
  parsePersonaTemplate,
  parseSequenceTemplate,
  TEMPLATE_COLLECTIONS,
  type PersonaTemplate,
  type SequenceTemplate,
  type Template,
  type TemplateKind,
  type TemplateParse,
} from "./model.ts";
import { STARTER_TEMPLATES } from "./starters.ts";

export interface TemplateFilter {
  /** Only the templates of this industry (its playbook), compared without case. */
  readonly industry?: string | undefined;
  /** Only the templates for this goal (CR-255). */
  readonly goal?: string | undefined;
}

export interface TemplateList<T extends Template> {
  readonly items: readonly T[];
  /** Every industry the valid templates name, sorted: the playbooks on offer. */
  readonly industries: readonly string[];
  /** Records left out because they failed their check. */
  readonly skipped: number;
}

export interface TemplateLibrary {
  personas(filter?: TemplateFilter): Promise<TemplateList<PersonaTemplate>>;
  persona(id: string): Promise<PersonaTemplate>;
  sequences(filter?: TemplateFilter): Promise<TemplateList<SequenceTemplate>>;
  sequence(id: string): Promise<SequenceTemplate>;
}

type Parser<T> = (id: string, data: Readonly<Record<string, unknown>>) => TemplateParse<T>;

const sameText = (left: string, right: string) =>
  left.trim().toLocaleLowerCase("en") === right.trim().toLocaleLowerCase("en");

export function templateLibrary(reader: CollectionsReader): TemplateLibrary {
  async function offered<T>(kind: TemplateKind, parse: Parser<T>) {
    const own = await reader.records(TEMPLATE_COLLECTIONS[kind]);
    const records = own.length > 0 ? own : STARTER_TEMPLATES[kind];
    return records
      .slice(0, TEMPLATE_LIBRARY_ITEMS_MAX)
      .map((record) => ({ id: record.id, parsed: parse(record.id, record.data) }));
  }

  async function list<T extends Template>(
    kind: TemplateKind,
    parse: Parser<T>,
    filter: TemplateFilter,
  ): Promise<TemplateList<T>> {
    const parsed = (await offered(kind, parse)).map((record) => record.parsed);
    const valid = parsed.flatMap((result) => (result.ok ? [result.template] : []));
    const industries = new Map<string, string>();
    for (const { industry } of valid)
      if (industry !== null) industries.set(industry.toLocaleLowerCase("en"), industry);
    const { industry, goal } = filter;
    return {
      items: valid.filter(
        (template) =>
          (industry === undefined ||
            (template.industry !== null && sameText(template.industry, industry))) &&
          (goal === undefined || template.goal === goal),
      ),
      industries: [...industries.values()].sort((a, b) => a.localeCompare(b, "en")),
      skipped: parsed.length - valid.length,
    };
  }

  async function find<T>(kind: TemplateKind, parse: Parser<T>, id: string): Promise<T> {
    const record = (await offered(kind, parse)).find((item) => item.id === id);
    if (record === undefined)
      throw new AppError(TEMPLATE_LIBRARY_ERRORS.notFound, { details: { kind, id } });
    if (!record.parsed.ok)
      throw new AppError(TEMPLATE_LIBRARY_ERRORS.templateInvalid, {
        details: { kind, id, fields: [...record.parsed.fields] },
      });
    return record.parsed.template;
  }

  return Object.freeze({
    personas: (filter = {}) => list("persona", parsePersonaTemplate, filter),
    persona: (id) => find("persona", parsePersonaTemplate, id),
    sequences: (filter = {}) => list("sequence", parseSequenceTemplate, filter),
    sequence: (id) => find("sequence", parseSequenceTemplate, id),
  } satisfies TemplateLibrary);
}
