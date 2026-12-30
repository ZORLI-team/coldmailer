// AC-F004-4: the committed migrations apply cleanly from empty on local D1.
import { applyD1Migrations } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

const TABLES = [
  "account_commitment_suggestions",
  "account_commitments",
  "account_history",
  "account_introductions",
  "account_note_versions",
  "account_notes",
  "account_relationships",
  "address_checks",
  "angle_reviews",
  "angles",
  "api_keys",
  "approved_answers",
  "attribute_definitions",
  "attribute_values",
  "audit_log",
  "booking_connections",
  "calibration_marks",
  "calibrations",
  "auto_approval_rules",
  "placement_checks",
  "placement_tests",
  "campaign_mailboxes",
  "campaigns",
  "companies",
  "company_claims",
  "contact_emails",
  "contacts",
  "crm_records",
  "data_exports",
  "data_keys",
  "dead_letters",
  "delivery_problems",
  "dnc_domains",
  "draft_approvals",
  "draft_reminders",
  "draft_versions",
  "drafts",
  "email_group_items",
  "email_groups",
  "enrollments",
  "event_archives",
  "evidence",
  "fit_scores",
  "follow_ups",
  "goals",
  "idempotency_keys",
  "imports",
  "inbox_search_documents",
  "inbox_threads",
  "mailbox_app_links",
  "mailbox_bounce_limits",
  "mailbox_credentials",
  "mailbox_sender_details",
  "mailbox_syncs",
  "mailboxes",
  "meetings",
  "messages",
  "offer_versions",
  "offers",
  "outbox_events",
  "persona_proposals",
  "persona_versions",
  "personas",
  "own_site_signals",
  "place_marks",
  "processed_events",
  "provider_app_refresh_failures",
  "provider_apps",
  "research_batches",
  "research_briefs",
  "resource_scopes",
  "result_counts",
  "result_drafts",
  "result_enrollments",
  "result_sends",
  "saved_views",
  "sending_domain_rechecks",
  "sending_domains",
  "sequence_addresses",
  "sequence_steps",
  "sequences",
  "settings",
  "signatures",
  "site_signals",
  "suppressions",
  "task_agents",
  "task_alerts",
  "task_history",
  "task_links",
  "task_pauses",
  "task_rule_runs",
  "task_rules",
  "task_skips",
  "task_type_versions",
  "task_types",
  "tasks",
  "templates",
  "thread_counters",
  "thread_participants",
  "threads",
  "tracked_links",
  "tracking_controls",
  "tracking_domains",
  "tracking_events",
  "tracking_expiry",
  "tracking_hostnames",
  "triage_results",
  "vault_entries",
  "webhook_deliveries",
  "webhook_endpoints",
  "webhook_log_expiry",
  "webhook_retries",
  "wins",
];

/**
 * The FTS5 indexes of the inbox (T-034) and of companies and people (CR-230)
 * and the tables SQLite keeps for them. Their rows are reached through the
 * scoped tables they index, so they need no workspace index of their own.
 */
const FULL_TEXT_TABLES = ["inbox_search", "companies_search", "contacts_search"].flatMap((name) => [
  name,
  ...["config", "data", "docsize", "idx"].map((part) => `${name}_${part}`),
]);
/** The words of the two search indexes, read from them (CR-235): they hold nothing themselves. */
const TERM_TABLES = ["companies_terms", "contacts_terms"];

async function tableNames(db: D1Database): Promise<string[]> {
  const { results } = await db
    .prepare(
      "select name from sqlite_master where type = 'table' and name not like 'sqlite_%' order by name",
    )
    .all<{ name: string }>();
  return results.map((row) => row.name);
}

describe("migrations on local D1", () => {
  it("AC-F004-4 apply cleanly from an empty database, once", async () => {
    expect(await tableNames(env.EMPTY_DB)).toEqual([]);
    await applyD1Migrations(env.EMPTY_DB, env.TEST_MIGRATIONS);
    expect(await tableNames(env.EMPTY_DB)).toEqual(
      ["d1_migrations", ...TABLES, ...FULL_TEXT_TABLES, ...TERM_TABLES].sort(),
    );
    await applyD1Migrations(env.EMPTY_DB, env.TEST_MIGRATIONS);
    const applied = await env.EMPTY_DB.prepare("select name from d1_migrations").all<{
      name: string;
    }>();
    expect(applied.results.map((row) => row.name)).toEqual([
      "0001_base.sql",
      "0002_ownership.sql",
      "0003_provider_apps.sql",
      "0004_mailboxes.sql",
      "0005_sending_domains.sql",
      "0006_suppressions.sql",
      "0007_messages.sql",
      "0008_threads.sql",
      "0009_models.sql",
      "0010_triage.sql",
      "0011_inbox.sql",
      "0012_drafts.sql",
      "0013_approvals.sql",
      "0014_sequences.sql",
      "0015_offers.sql",
      "0016_personas.sql",
      "0017_companies.sql",
      "0018_research.sql",
      "0019_fit.sql",
      "0020_contacts.sql",
      "0021_angles.sql",
      "0022_review.sql",
      "0023_campaigns.sql",
      "0024_results.sql",
      "0025_campaign_archive.sql",
      "0026_tracking_domains.sql",
      "0027_tracking.sql",
      "0028_tracking_labels.sql",
      "0029_webhooks.sql",
      "0030_data_rights.sql",
      "0031_webhook_retention.sql",
      "0032_tracking_removed_hostnames.sql",
      "0033_research_batches.sql",
      "0034_enrollments_live_address.sql",
      "0035_mailbox_health.sql",
      "0036_campaigns_live_sequence.sql",
      "0037_events_type_index.sql",
      "0038_idempotency_keys.sql",
      "0039_archived_items.sql",
      "0040_account_memory.sql",
      "0041_attributes.sql",
      "0042_account_introductions.sql",
      "0043_account_commitment_suggestions.sql",
      "0044_account_history.sql",
      "0045_results_contacted.sql",
      "0046_crm_records.sql",
      "0047_tracking_control_versions.sql",
      "0048_company_thread_indexes.sql",
      "0049_mailbox_sync_failures.sql",
      "0050_reminder_failures.sql",
      "0051_webhook_endpoint_failures.sql",
      "0052_follow_ups.sql",
      "0053_research_per_persona.sql",
      "0054_thread_assignee.sql",
      "0055_site_signals.sql",
      "0056_persona_site_signals.sql",
      "0057_address_checks.sql",
      "0058_bookings.sql",
      "0059_agent_gaps.sql",
      "0060_sender_details.sql",
      "0061_delivery_problems.sql",
      "0062_contact_places.sql",
      "0063_angle_attempts.sql",
      "0064_fit_inputs.sql",
      "0065_own_site_signals.sql",
      "0066_mailbox_bounce_limits.sql",
      "0067_tasks.sql",
      "0068_task_links.sql",
      "0069_reply_tasks.sql",
      "0070_task_rules.sql",
      "0071_research_tasks.sql",
      "0072_email_groups.sql",
      "0073_type_suggestions.sql",
      "0074_agents_do_the_work.sql",
      "0075_no_built_in_ai.sql",
      "0076_research_findings.sql",
      "0077_why_now.sql",
      "0078_nudges.sql",
      "0079_place_lookups.sql",
      "0080_list_indexes.sql",
      "0081_scale_indexes.sql",
      "0082_stored_stages.sql",
      "0083_event_archives.sql",
      "0084_import_parts.sql",
      "0085_research_until_done.sql",
      "0086_export_files.sql",
      "0087_search_terms.sql",
      "0088_auto_approval.sql",
      "0089_import_by_agent.sql",
      "0090_import_companies.sql",
      "0091_scheduled_agents.sql",
      "0092_placement_tests.sql",
      "0093_offer_goals.sql",
      "0094_goals_and_wins.sql",
      "0095_repeat_wins.sql",
      "0096_campaign_end_dates.sql",
    ]);
  });

  it("AC-F004-4 every table has an index starting with workspace_id (CL-DATA-02)", async () => {
    await applyD1Migrations(env.EMPTY_DB, env.TEST_MIGRATIONS);
    for (const table of TABLES) {
      const indexes = await env.EMPTY_DB.prepare(
        `select name from pragma_index_list('${table}')`,
      ).all<{ name: string }>();
      const leading = await Promise.all(
        indexes.results.map(async ({ name }) => {
          const columns = await env.EMPTY_DB.prepare(
            `select name from pragma_index_info('${name}') order by seqno`,
          ).all<{ name: string }>();
          return columns.results[0]?.name;
        }),
      );
      expect(leading, table).toContain("workspace_id");
    }
  });
});
