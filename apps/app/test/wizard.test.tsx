// T-093: the wizard pattern (CR-114, board Patterns): where a person stands
// comes from what is done (resume at the first step not done; a step opens
// once the ones before it are done or optional), and every agent prompt the
// two wizards show asks only for what the API's MCP tools do, never to
// send, launch or approve.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  canOpen,
  numberOf,
  resumeAt,
  stepAfter,
  stepBefore,
  type WizardStep,
} from "../src/components/wizard/steps.ts";
import campaignWords from "../src/routes/campaigns/new/components/messages.json";
import connectWords from "../src/routes/mailboxes/connect/components/messages.json";

const steps = (done: readonly boolean[], optional = -1): WizardStep<string>[] =>
  done.map((isDone, index) => ({
    id: `s${String(index + 1)}`,
    title: `Step ${String(index + 1)}`,
    done: isDone,
    optional: index === optional,
  }));

describe("the wizard pattern", () => {
  it("T-093 resumes at the first step not done, and the last when all are", () => {
    expect(resumeAt(steps([true, false, false]))).toBe("s2");
    expect(resumeAt(steps([true, true, false], 1))).toBe("s3");
    expect(resumeAt(steps([true, false, false], 1))).toBe("s2");
    expect(resumeAt(steps([true, true, true]))).toBe("s3");
  });

  it("T-093 a step opens once every step before it is done or optional; done steps open again", () => {
    const list = steps([true, false, false, false], 1);
    expect(canOpen(list, "s1")).toBe(true);
    expect(canOpen(list, "s2")).toBe(true);
    expect(canOpen(list, "s3")).toBe(true);
    expect(canOpen(list, "s4")).toBe(false);
    expect(canOpen(list, "missing")).toBe(false);
    expect(numberOf(list, "s3")).toBe(3);
    expect(stepAfter(list, "s3")).toBe("s4");
    expect(stepAfter(list, "s4")).toBeUndefined();
    expect(stepBefore(list, "s1")).toBeUndefined();
    expect(stepBefore(list, "s2")).toBe("s1");
  });

  it("T-093 every wizard prompt asks only for what the API's MCP tools do, and never to send, launch or approve", () => {
    const toolDir = join(process.cwd(), "../api/src/mcp/tools");
    const tools = new Set(
      readdirSync(toolDir)
        .filter((file) => file.endsWith(".ts") && !file.endsWith(".test.ts"))
        .flatMap((file) =>
          [...readFileSync(join(toolDir, file), "utf8").matchAll(/name: "([a-z_]+)"/g)].map(
            (match) => match[1],
          ),
        ),
    );
    const needs: Record<string, string[]> = {
      "prompt.draft": [
        "list_offers",
        "list_personas",
        "list_sequences",
        "create_campaign",
        "get_handoff_link",
      ],
      "prompt.finish": ["list_mailboxes", "update_campaign"],
      "prompt.companies": ["preview_import", "import_companies"],
      "prompt.review": ["get_campaign"],
      "prompt.offer": ["draft_offer_from_url", "create_offer"],
      "prompt.persona": ["list_persona_templates", "start_persona_from_template"],
      "prompt.sequence": ["list_sequence_templates", "start_sequence_from_template"],
      "prompt.mailbox": ["start_mailbox_connection"],
      "prompt.any": ["get_mailbox_connect_options", "start_mailbox_connection"],
      "prompt.google": ["start_mailbox_connection"],
      "prompt.microsoft": ["start_mailbox_connection"],
      "prompt.smtp": ["get_smtp_connect_link"],
    };
    const prompts: Record<string, string> = Object.fromEntries(
      [...Object.entries(campaignWords), ...Object.entries(connectWords)].filter(([key]) =>
        key.startsWith("prompt."),
      ),
    );
    expect(Object.keys(prompts).sort()).toEqual(Object.keys(needs).sort());
    for (const [key, prompt] of Object.entries(prompts)) {
      for (const tool of needs[key] ?? []) expect(tools.has(tool), `${key}: ${tool}`).toBe(true);
      // An agent never sends, launches or approves: a prompt may only leave that to the person.
      const asks = prompt
        .replace(/Leave launching to me\./, "")
        .replace(/where I review it and launch it/, "");
      expect(asks, key).not.toMatch(/\b(send|launch|approve|resume)\b/i);
    }
  });
});
