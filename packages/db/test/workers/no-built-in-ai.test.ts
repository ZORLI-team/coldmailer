// CR-186: the migration that removes the built-in AI deletes its tables, its
// settings and the provider keys, and keeps every other key and setting.
import { applyD1Migrations } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

const REMOVAL = "0075_no_built_in_ai.sql";
const AT = 1_790_000_000_000;

async function names(query: string): Promise<unknown[]> {
  const { results } = await env.EMPTY_DB.prepare(query).all();
  return results.map((row) => Object.values(row)[0]);
}

describe("removing the built-in AI", () => {
  it("CR-186 deletes the AI tables, settings and keys and nothing else", async () => {
    const at = env.TEST_MIGRATIONS.findIndex((each) => each.name === REMOVAL);
    await applyD1Migrations(env.EMPTY_DB, env.TEST_MIGRATIONS.slice(0, at));
    const key = env.EMPTY_DB.prepare(
      "insert into vault_entries values (?1, ?2, ?2, ?3, 'fake', 'fake', 1, 'fake', null, null)",
    );
    const setting = env.EMPTY_DB.prepare(
      "insert into settings values (?1, ?2, ?2, ?3, 4, ?4, null)",
    );
    await env.EMPTY_DB.batch([
      key.bind("ws_1", AT, "models.key.openai_compatible"),
      key.bind(null, AT, "models.key.anthropic"),
      key.bind("ws_1", AT, "tracking.cloudflare_token"),
      key.bind(null, AT, "buildbase.api_token"),
      setting.bind("ws_1", AT, "models", "{}"),
      setting.bind(null, AT, "model_gateway", "{}"),
      setting.bind("ws_1", AT, "sending_pause", '{"paused":true}'),
      setting.bind(
        "ws_1",
        AT,
        "agent_work",
        '{"replies":true,"research":true,"holdingReply":"Thanks, more soon."}',
      ),
    ]);

    await applyD1Migrations(env.EMPTY_DB, env.TEST_MIGRATIONS);

    expect(await names("select name from vault_entries order by name")).toEqual([
      "buildbase.api_token",
      "tracking.cloudflare_token",
    ]);
    const { results } = await env.EMPTY_DB.prepare(
      "select section, version, value from settings order by section",
    ).all();
    expect(results).toEqual([
      { section: "agent_work", version: 5, value: '{"holdingReply":"Thanks, more soon."}' },
      { section: "sending_pause", version: 4, value: '{"paused":true}' },
    ]);
    expect(
      await names(
        "select name from sqlite_master where name like 'model\\_%' escape '\\' or name like 'persona_agent%'",
      ),
    ).toEqual([]);
  });
});
