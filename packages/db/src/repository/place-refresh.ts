/**
 * Works out again where the people and companies stand whose place may have
 * changed (CR-230). The triggers of migration 0082 mark them in
 * `place_marks`; each part of the work takes some marks and, in one batch,
 * writes the places they lead to and removes them, so a change made meanwhile
 * is either seen here or marked again. The places themselves are the
 * expressions of `places.ts`: nothing here decides one.
 */
import { sql, type SQL } from "drizzle-orm";
import { SQLiteAsyncDialect } from "drizzle-orm/sqlite-core";
import type { placeMarks } from "../schema/place-marks.ts";
import {
  companyPlace,
  enrolledPlace,
  enrolledStranger,
  onAnyDomain,
  personPlace,
} from "./places.ts";

export interface RefreshLimits {
  /** Most marks one part takes. */
  readonly marks: number;
  /** Most parts in this call; what is left waits for the next one. */
  readonly parts: number;
}

type Kind = (typeof placeMarks.$inferSelect)["kind"];

const list = (ids: readonly string[]) => sql`(select value from json_each(${JSON.stringify(ids)}))`;

/** Marks of `kind` for the ids `source` selects. */
const markAll = (workspaceId: string, kind: Kind, now: number, source: SQL) =>
  sql`insert into place_marks(workspace_id, created_at, updated_at, kind, id) select ${workspaceId}, ${now}, ${now}, ${kind}, m.id from (${source}) m where true on conflict do nothing`;

/** A sequence stands for its running enrolments, a domain for the companies and people it covers. */
function spread(workspaceId: string, now: number, of: (kind: Kind) => readonly string[]): SQL[] {
  const [sequences, domains] = [of("sequence"), of("domain")];
  return [
    ...(sequences.length === 0
      ? []
      : [
          markAll(
            workspaceId,
            "enrollment",
            now,
            sql`select e.id from enrollments e where e.workspace_id = ${workspaceId} and e.sequence_id in ${list(sequences)} and e.status = 'active'`,
          ),
        ]),
    ...(domains.length === 0
      ? []
      : [
          markAll(
            workspaceId,
            "company",
            now,
            sql`select companies.id from companies where companies.workspace_id = ${workspaceId} and ${onAnyDomain("company", list(domains))}`,
          ),
          markAll(
            workspaceId,
            "contact",
            now,
            sql`select contacts.id from contacts where contacts.workspace_id = ${workspaceId} and contacts.email is not null and ${onAnyDomain("person", list(domains))}`,
          ),
        ]),
  ];
}

/** The stage of a place (`<stage>:<reason>`), which is worked out once. */
const stageIn = (place: SQL) =>
  sql`(select substr(p.place, 1, instr(p.place, ':') - 1) from (select ${place} as place limit 1) p)`;

/** Writes the stages these marks lead to. */
function placed(workspaceId: string, of: (kind: Kind) => readonly string[]): SQL[] {
  const [firms, people, enrolled] = [of("company"), of("contact"), of("enrollment")];
  const theirs = sql`select t.address from enrollments t where t.id in ${list(enrolled)} and +t.workspace_id = ${workspaceId}`;
  return [
    ...(firms.length === 0
      ? []
      : [
          sql`update companies set stage = ${stageIn(companyPlace())} where id in ${list(firms)} and +workspace_id = ${workspaceId}`,
        ]),
    sql`update contacts set stage = ${stageIn(personPlace())} where +workspace_id = ${workspaceId} and id in (
      select value from json_each(${JSON.stringify(people)})
      union select c.id from contacts c where c.workspace_id = ${workspaceId} and c.company_id in ${list(firms)}
      union select t.contact_id from enrollments t where t.id in ${list(enrolled)} and +t.workspace_id = ${workspaceId} and t.contact_id is not null
      union select c.id from contacts c where c.workspace_id = ${workspaceId} and c.email in (${theirs}))`,
    ...(enrolled.length === 0
      ? []
      : [
          sql`update enrollments set stage = case when ${enrolledStranger()} then ${stageIn(enrolledPlace())} end where +workspace_id = ${workspaceId} and id in (
            select p.id from enrollments p where p.workspace_id = ${workspaceId} and p.address in (${theirs}))`,
        ]),
  ];
}

const dialect = new SQLiteAsyncDialect();

/** A statement of the batch: Drizzle's own batch takes no SQL of one's own. */
function prepared(d1: D1Database, statement: SQL): D1PreparedStatement {
  const { sql: text, params } = dialect.sqlToQuery(statement);
  return d1.prepare(text).bind(...params);
}

/** Answers whether every place of the workspace is up to date now. */
export async function refreshPlaces(
  d1: D1Database,
  workspaceId: string,
  now: number,
  { marks, parts }: RefreshLimits,
): Promise<boolean> {
  for (let part = 0; part < parts; part += 1) {
    // Sequences and domains, which stand for others, are not left for last.
    const { results } = await prepared(
      d1,
      sql`select kind, id from place_marks where workspace_id = ${workspaceId} order by kind desc limit ${marks}`,
    ).all();
    const taken = results as { kind: Kind; id: string }[];
    if (taken.length === 0) return true;
    const of = (kind: Kind) => taken.flatMap((mark) => (mark.kind === kind ? [mark.id] : []));
    const kinds = [...new Set(taken.map(({ kind }) => kind))];
    const done = kinds.map(
      (kind) =>
        sql`delete from place_marks where workspace_id = ${workspaceId} and kind = ${kind} and id in ${list(of(kind))}`,
    );
    await d1.batch(
      [...done, ...spread(workspaceId, now, of), ...placed(workspaceId, of)].map((statement) =>
        prepared(d1, statement),
      ),
    );
    const spreads = kinds.some((kind) => kind === "sequence" || kind === "domain");
    if (taken.length < marks && !spreads) return true;
  }
  return false;
}

/**
 * At most `limit` workspaces with marks, in no fixed order. Each is found from
 * the one before by the index, so it costs the same however many marks they have.
 */
export async function staleWorkspaces(d1: D1Database, limit: number): Promise<string[]> {
  const { results } = await prepared(
    d1,
    sql`with recursive w(id) as (
        select min(workspace_id) from place_marks
        union all select (select min(m.workspace_id) from place_marks m where m.workspace_id > w.id) from w where w.id is not null)
      select id from w where id is not null order by random() limit ${limit}`,
  ).all();
  return (results as { id: string }[]).map(({ id }) => id);
}
