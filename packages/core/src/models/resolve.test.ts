import { describe, expect, it } from "vitest";
import type { ModelProfile } from "./profile.ts";
import { resolveProfile, type MemberRules, type ProviderCapabilities } from "./resolve.ts";

const OPEN: MemberRules = { allowedProviders: null, membersMayChoose: true };
const installed: ProviderCapabilities = (id) =>
  ({
    "workers-ai": ["chat", "structured", "embed"] as const,
    anthropic: ["chat", "structured", "tools"] as const,
    openai: ["chat", "structured", "embed", "tools"] as const,
  })[id] ?? null;

function profile(overrides: Partial<ModelProfile> & Pick<ModelProfile, "level">): ModelProfile {
  return {
    scopeId: null,
    task: null,
    provider: "workers-ai",
    model: `${overrides.level}-model`,
    capabilities: ["chat", "structured"],
    keySource: "platform",
    temperature: null,
    maxTokens: null,
    pricing: null,
    ...overrides,
  };
}

const scope = { campaignId: "cmp_1", mailboxId: "mbx_1", memberId: "usr_1" };
const triage = { task: "triage" as const, needs: ["structured" as const], scope };

const everyLevel: ModelProfile[] = [
  profile({ level: "instance" }),
  profile({ level: "workspace" }),
  profile({ level: "member", scopeId: "usr_1" }),
  profile({ level: "mailbox", scopeId: "mbx_1" }),
  profile({ level: "campaign", scopeId: "cmp_1" }),
  profile({ level: "request" }),
];

describe("resolveProfile", () => {
  it("AC-F026-1 picks the most specific level: request, campaign, mailbox, member, workspace, instance", () => {
    const order: string[] = [];
    let left = [...everyLevel];
    for (;;) {
      const { profile: chosen } = resolveProfile(left, triage, OPEN, installed);
      if (chosen === null) break;
      order.push(chosen.level);
      left = left.filter((each) => each !== chosen);
    }
    expect(order).toEqual(["request", "campaign", "mailbox", "member", "workspace", "instance"]);
  });

  it("AC-F026-1 skips a profile that lacks a needed capability and takes the next level", () => {
    const candidates = [
      profile({ level: "campaign", scopeId: "cmp_1", capabilities: ["chat"] }),
      profile({ level: "workspace" }),
    ];
    const resolution = resolveProfile(candidates, triage, OPEN, installed);
    expect(resolution.profile?.level).toBe("workspace");
    expect(resolution.skipped).toEqual([
      { slot: "campaign:cmp_1:*", reason: "missing_capability" },
    ]);
  });

  it("AC-F026-1 skips a profile whose provider cannot do the task, or is not installed", () => {
    const candidates = [
      profile({ level: "member", scopeId: "usr_1", provider: "gone" }),
      profile({ level: "workspace", provider: "anthropic", capabilities: ["embed"] }),
      profile({ level: "instance", provider: "openai", capabilities: ["embed"] }),
    ];
    const resolution = resolveProfile(
      candidates,
      { task: "embedding", needs: ["embed"], scope },
      OPEN,
      installed,
    );
    expect(resolution.profile?.provider).toBe("openai");
    expect(resolution.skipped.map((each) => each.reason)).toEqual([
      "provider_not_installed",
      "provider_missing_capability",
    ]);
  });

  it("AC-F026-1 within a level a profile for the task comes before one for every task", () => {
    const candidates = [
      profile({ level: "workspace", model: "any-task" }),
      profile({ level: "workspace", task: "triage", model: "triage-only" }),
      profile({ level: "workspace", task: "drafting", model: "drafting-only" }),
    ];
    expect(resolveProfile(candidates, triage, OPEN, installed).profile?.model).toBe("triage-only");
    const research = { ...triage, task: "research" as const };
    expect(resolveProfile(candidates, research, OPEN, installed).profile?.model).toBe("any-task");
  });

  it("AC-F026-1 a campaign, mailbox or member profile applies only to its own campaign, mailbox or member", () => {
    const candidates = [
      profile({ level: "mailbox", scopeId: "mbx_other" }),
      profile({ level: "member", scopeId: "usr_other" }),
      profile({ level: "campaign", scopeId: "cmp_1" }),
      profile({ level: "instance" }),
    ];
    expect(resolveProfile(candidates, triage, OPEN, installed).profile?.level).toBe("campaign");
    const elsewhere = { ...triage, scope: { mailboxId: "mbx_1" } };
    expect(resolveProfile(candidates, elsewhere, OPEN, installed).profile?.level).toBe("instance");
  });

  it("AC-F026-1 answers no profile when nothing can do the task", () => {
    const resolution = resolveProfile(
      [profile({ level: "workspace" })],
      { task: "chat", needs: ["chat", "tools"], scope },
      OPEN,
      installed,
    );
    expect(resolution).toEqual({
      profile: null,
      skipped: [{ slot: "workspace::*", reason: "missing_capability" }],
    });
  });

  it("AC-F026-4 below the workspace, a provider outside the allowed list is skipped; the workspace's own choice is not", () => {
    const rules: MemberRules = { allowedProviders: ["workers-ai"], membersMayChoose: true };
    const candidates = [
      profile({ level: "request", provider: "openai" }),
      profile({ level: "member", scopeId: "usr_1", provider: "anthropic" }),
      profile({ level: "mailbox", scopeId: "mbx_1" }),
      profile({ level: "workspace", provider: "openai" }),
    ];
    const resolution = resolveProfile(candidates, triage, rules, installed);
    expect(resolution.profile?.level).toBe("mailbox");
    expect(resolution.skipped).toEqual([{ slot: "request::*", reason: "provider_not_allowed" }]);
    const onlyWorkspace = resolveProfile(candidates.slice(3), triage, rules, installed);
    expect(onlyWorkspace.profile?.provider).toBe("openai");
  });

  it("AC-F026-4 when members may not choose, only the workspace's and the instance's profiles count", () => {
    const rules: MemberRules = { allowedProviders: null, membersMayChoose: false };
    const resolution = resolveProfile(everyLevel, triage, rules, installed);
    expect(resolution.profile?.level).toBe("workspace");
    expect(new Set(resolution.skipped.map((each) => each.reason))).toEqual(
      new Set(["members_may_not_choose"]),
    );
  });
});
