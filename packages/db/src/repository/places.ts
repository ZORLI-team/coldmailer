/**
 * Where each person and company stands (CR-204), worked out by D1 from the
 * rows that decide it, as `<stage>:<reason>` (`@ce/core/places`). The first
 * line that applies wins and the last one always does, so everybody has
 * exactly one place. For scoped reads of `contacts`, `companies` and
 * `enrollments`: each subquery keeps to the workspace of the outer row.
 *
 * What is in Review is decided as the review queue decides it
 * (`features/review/store.ts`); the places' tests compare the two.
 */
import { sql, type SQL } from "drizzle-orm";

const UNFINISHED = "('open', 'taken', 'blocked', 'review')";

/** `from <table> <alias>`, limited to the workspace of the outer row. */
const rows = (table: string, alias: string, workspace: string) =>
  `from ${table} ${alias} where ${alias}.workspace_id = ${workspace}`;

/** The domain of a person's own address, which may not be their company's (CR-220). */
const ADDRESS_DOMAIN = "lower(substr(contacts.email, instr(contacts.email, '@') + 1))";

/**
 * What an enrolment (`e`) says of its person; a campaign that is not running
 * holds it. An answer after the last email is in the results alone, since a
 * completed enrolment does not change again (CR-220).
 */
const ENROLMENT = `case
  when e.status = 'paused' then 'paused:' || coalesce(e.pause_reason, '')
  when e.status = 'active' then coalesce(
    (select 'paused:campaign_' || k.status ${rows("campaigns", "k", "e.workspace_id")}
      and k.sequence_id = e.sequence_id and k.status in ('draft', 'paused') limit 1),
    case when e.steps_sent = 0 then 'queued:' else 'in_sequence:' end)
  when e.status = 'completed' then coalesce(
    (select case when r.unsubscribed = 1 then 'stopped:unsubscribed'
        when r.replied = 1 then 'replied:replied' end
      ${rows("result_enrollments", "r", "e.workspace_id")} and r.enrollment_id = e.id), 'finished:')
  when e.stop_reason in ('replied', 'company_replied', 'meeting_booked')
    then 'replied:' || e.stop_reason
  else 'stopped:' || coalesce(e.stop_reason, '') end`;

/** `domain` and the three above it: a do-not-contact domain covers those below it. */
function domainAndAbove(domain: string): readonly string[] {
  const above = (inner: string) => `substr(${inner}, instr(${inner}, '.') + 1)`;
  // The host of a page on a shared site, such as `youtube.com/@name` (CR-258); else the domain again.
  const host = `substr(${domain}, 1, instr(${domain} || '/', '/') - 1)`;
  return [domain, host, above(domain), above(above(domain)), above(above(above(domain)))];
}

/** Whether a do-not-contact domain covers `domain`. */
function onList(domain: string, workspace: string): string {
  const names = domainAndAbove(domain).join(", ");
  return `exists (select 1 ${rows("dnc_domains", "n", workspace)} and n.domain in (${names}))`;
}

/** Whether any of these domains covers a row of `companies`, or the address of a row of `contacts`. */
export function onAnyDomain(whose: "company" | "person", domains: SQL): SQL {
  const names = domainAndAbove(whose === "company" ? "companies.domain" : ADDRESS_DOMAIN);
  return sql`(${sql.join(
    names.map((name) => sql`${sql.raw(name)} in ${domains}`),
    sql` or `,
  )})`;
}

/** Whether a do-not-contact domain covers a row of `companies`, for its scoped reads. */
export function companyOnDoNotContact(): SQL {
  return sql.raw(onList("companies.domain", "companies.workspace_id"));
}

/** The lines that place a company; `id` and `workspace` name the outer row's columns. */
function companyLines(id: string, workspace: string) {
  const brief = (place: string, where: string) =>
    `(select ${place} ${rows("research_briefs", "b", workspace)} and b.company_id = ${id} and ${where} order by b.started_at desc limit 1)`;
  const scored = (place: string, status: string) =>
    `(select ${place} ${rows("fit_scores", "f", workspace)} and f.company_id = ${id} and f.status = '${status}' order by f.scored_at desc limit 1)`;
  return {
    running: brief("'researching:running'", "b.status = 'running'"),
    queued: `(select 'researching:queued' from research_batches r, json_each(r.items) i
      where r.workspace_id = ${workspace} and r.status = 'running'
      and json_extract(i.value, '$.companyId') = ${id}
      and json_extract(i.value, '$.state') = 'queued' limit 1)`,
    waiting: brief("'researching:waiting'", "b.status = 'waiting'"),
    fits: scored("'fits:'", "accepted"),
    thin: brief("'needs_look:' || coalesce(b.thin_reason, 'thin')", "b.status = 'thin'"),
    notAFit: scored("'not_a_fit:' || coalesce(f.rule, 'score')", "rejected"),
    failed: brief(
      "'failed:' || coalesce(b.failure_reason, 'error')",
      "b.status in ('failed', 'stopped')",
    ),
    // Researched, and nothing says whether it fits.
    unscored: brief("'needs_look:unscored'", "b.status = 'completed'"),
  };
}

/** Where a row of `companies` stands. */
export function companyPlace(): SQL<string> {
  const workspace = "companies.workspace_id";
  const lines = companyLines("companies.id", workspace);
  return sql<string>`${sql.raw(`coalesce(
    case when ${onList("companies.domain", workspace)} then 'do_not_contact:' end,
    ${lines.running}, ${lines.queued}, ${lines.waiting}, ${lines.fits},
    ${lines.thin}, ${lines.notAFit}, ${lines.failed}, ${lines.unscored},
    'not_started:')`)}`;
}

/** Where a row of `contacts` stands. */
export function personPlace(): SQL<string> {
  const workspace = "contacts.workspace_id";
  const company = companyLines("contacts.company_id", workspace);
  // Two lookups rather than an "or": without table statistics SQLite answers an "or" beside
  // `e.status` from the status index, and reads every live enrolment for each person (CR-229).
  const theirs = `e.id in (select i.id ${rows("enrollments", "i", workspace)} and i.contact_id = contacts.id
    union all select i.id ${rows("enrollments", "i", workspace)} and i.address = contacts.email)`;
  const enrolment = (where: string) =>
    `(select ${ENROLMENT} ${rows("enrollments", "e", workspace)} and ${theirs} and ${where} order by e.id desc limit 1)`;
  /** The run whose first emails count: the one that found the company fits. */
  const fittingRun = (run: string) =>
    `exists (select 1 ${rows("fit_scores", "f", workspace)} and f.company_id = contacts.company_id and f.run_id = ${run} and f.status = 'accepted')`;
  // The `+` keeps SQLite off the index of runs, which holds every task of the workspace (CR-229).
  const task = (place: string, where: string) =>
    `(select ${place} ${rows("tasks", "t", workspace)} and t.contact_id = contacts.id and +t.run_id is not null and ${where} order by t.id desc limit 1)`;
  const inReview = `(select 'in_review:' || case
      when contacts.email is null then 'address_needed'
      when a.status = 'flagged' then 'flagged' else 'ready' end
    ${rows("angles", "a", workspace)} and a.contact_id = contacts.id and ${fittingRun("a.run_id")}
    and not exists (select 1 ${rows("angle_reviews", "v", workspace)} and v.contact_id = a.contact_id and v.run_id = a.run_id)
    and not exists (select 1 ${rows("tasks", "t", workspace)} and t.contact_id = a.contact_id and t.run_id = a.run_id and t.status in ${UNFINISHED})
    order by a.written_at desc limit 1)`;
  const rejected = `(select case v.decision when 'rejected' then 'left_out:rejected' end
    ${rows("angle_reviews", "v", workspace)} and v.contact_id = contacts.id order by v.reviewed_at desc limit 1)`;
  const at = (what: string) =>
    `(select o.${what} ${rows("companies", "o", workspace)} and o.id = contacts.company_id)`;
  return sql<string>`${sql.raw(`coalesce(
    ${enrolment("e.status in ('active', 'paused')")},
    ${inReview},
    ${task(
      `case when t.blocked_reason = 'person' then 'writing:by_person'
        when t.needs_person = 1 then 'writing:needs_person'
        when t.status = 'taken' then 'writing:taken' else 'writing:waiting' end`,
      `t.status in ${UNFINISHED}`,
    )},
    ${enrolment("e.status in ('stopped', 'completed')")},
    case when contacts.status = 'closed' then 'left_out:closed'
      when ${onList(at("domain"), workspace)} then 'left_out:do_not_contact'
      when ${onList(ADDRESS_DOMAIN, workspace)} then 'left_out:do_not_contact'
      when ${at("archived_at")} is not null then 'left_out:company_archived' end,
    ${rejected},
    ${company.running}, ${company.queued}, ${company.waiting},
    ${task(
      `case when t.status = 'failed' then 'left_out:writing_failed'
        when t.status = 'cancelled' then 'left_out:writing_cancelled'
        else 'left_out:no_reason' end`,
      `t.status in ('done', 'failed', 'cancelled') and ${fittingRun("t.run_id")}`,
    )},
    case when ${company.fits} is not null then 'not_started:not_asked' end,
    case when ${company.thin} is not null then 'researching:needs_look' end,
    case when ${company.notAFit} is not null then 'left_out:not_a_fit' end,
    case when ${company.failed} is not null then 'left_out:research_failed' end,
    case when ${company.unscored} is not null then 'researching:needs_look' end,
    'not_started:not_researched')`)}`;
}

/** Where a row of `enrollments` puts someone who is in no list of people. */
export function enrolledPlace(): SQL<string> {
  return sql<string>`(select ${sql.raw(ENROLMENT)} from enrollments e where e.id = enrollments.id)`;
}

/** An enrolment, the newest of its address, of someone who is in no list of people. */
export function enrolledStranger(): SQL {
  return sql.raw(`not exists (select 1 ${rows("contacts", "c", "enrollments.workspace_id")}
      and (c.id = enrollments.contact_id or c.email = enrollments.address))
    and not exists (select 1 ${rows("enrollments", "l", "enrollments.workspace_id")}
      and l.address = enrollments.address and l.id > enrollments.id)`);
}

/** An enrolment whose next email has been `sending` since `before` or longer, by the email's key. */
export function nextEmailStuckSince(before: number): SQL {
  return sql`exists (select 1 ${sql.raw(rows("messages", "m", "enrollments.workspace_id"))}
    and m.idempotency_key = enrollments.id || ':' || (enrollments.steps_sent + 1)
    and m.status = 'sending' and m.updated_at <= ${before})`;
}
