// T-095: Connect an agent's words held to the API's MCP tools: every line of
// what an agent can do names work a tool does, no tool sends, launches,
// resumes or approves, and no client step asks an agent to.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CAN, NEVER } from "../src/routes/settings/connect-agent/components/abilities.tsx";
import words from "../src/routes/settings/connect-agent/components/messages.json";

describe("Connect an agent and the MCP tools", () => {
  it("T-095 every line of what an agent can do is an MCP tool, and no tool sends, launches, resumes or approves", () => {
    const toolDir = join(process.cwd(), "../api/src/mcp/tools");
    const tools = new Set(
      readdirSync(toolDir)
        .filter((file) => file.endsWith(".ts") && !file.endsWith(".test.ts"))
        .flatMap((file) =>
          [...readFileSync(join(toolDir, file), "utf8").matchAll(/name: "([a-z_]+)"/g)].map(
            (match) => match[1] ?? "",
          ),
        ),
    );
    const needs: Record<string, string[]> = {
      "can.read": ["list_threads", "search_threads", "get_thread", "get_inbox_counts"],
      "can.draft": ["create_reply_draft", "rewrite_draft", "queue_reply_for_approval"],
      "can.setup": ["create_offer", "create_persona", "create_sequence", "create_campaign"],
      "can.import": ["import_companies", "search_discovery", "check_domain"],
      "can.mailbox": ["start_mailbox_connection"],
      "can.run": ["pause_campaign", "archive_campaign", "get_results"],
      // CR-125: every update that neither sends nor takes a secret.
      "can.settings": [
        "update_workspace_setting",
        "choose_model",
        "change_item_scope",
        "manage_tracking_domain",
        "reject_angle",
        "withdraw_reply_draft",
      ],
      // CR-122: route tools, and get_app_link for the screens that stay a person's.
      // CR-127: attributes, one tool by action.
      "can.more": [
        "add_offer_answer",
        "list_campaign_contacts",
        "manage_attributes",
        "get_app_link",
      ],
    };
    expect([...CAN].sort()).toEqual(Object.keys(needs).sort());
    for (const [key, list] of Object.entries(needs))
      for (const tool of list) expect(tools.has(tool), `${key}: ${tool}`).toBe(true);
    // What stays a person's click has no tool.
    expect(NEVER).toEqual(["never.send", "never.launch", "never.password", "never.admin"]);
    for (const tool of tools)
      expect(tool, tool).not.toMatch(
        /^(send|launch|resume|approve|enrol|enroll)_|_(send|launch|approve)$/,
      );
    // The try-it prompt is a read (get_inbox_counts), and no step asks the agent to send.
    for (const [key, text] of Object.entries(words))
      if (/^(claude|chatgpt|cursor|other)\.|^try/.test(key))
        expect(text, key).not.toMatch(/\b(send|launch|approve)\b/i);
  });
});
