import { AppError } from "@ce/core/errors";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import type { AdapterManifest } from "./registry.ts";
import { adapterRegistry, createAdapterRegistry } from "./registry.ts";
import type { MailboxAdapter, MailboxAdapterContext } from "./mail/contract/types.ts";

const manifest: AdapterManifest<"mailbox", { pollSeconds: number }> = {
  id: "fake-mail",
  kind: "mailbox",
  provider: "google",
  name: "Fake mail",
  configSchema: z.strictObject({ pollSeconds: z.number().int().positive() }),
  secrets: ["access_token", "refresh_token"],
  scopes: ["https://www.googleapis.com/auth/gmail.modify"],
  allowedFor: ["cold", "replies"],
};

const stubAdapter = (): MailboxAdapter => ({
  provider: "google",
  verify: () => Promise.resolve(),
  send: () => Promise.reject(new Error("not used")),
  currentPosition: () => Promise.resolve("1"),
  readChanges: () => Promise.resolve({ kind: "expired" }),
  resync: () => Promise.resolve({ messages: [], cursor: "1" }),
  close: () => Promise.resolve(),
});

const context = (config: unknown): MailboxAdapterContext => ({
  mailbox: { id: "mbx_1", address: "sam@sender.example" },
  config,
  credentials: { kind: "oauth", accessToken: () => Promise.resolve("token") },
  fetch: () => Promise.reject(new Error("no network in tests")),
  connect: () => {
    throw new Error("no sockets in tests");
  },
  now: () => 0,
});

function codeOf(run: () => unknown): string | null {
  try {
    run();
    return null;
  } catch (error) {
    return error instanceof AppError ? error.code : "not an AppError";
  }
}

describe("the adapter registry", () => {
  it("registers an adapter and builds it with its config parsed", () => {
    const registry = createAdapterRegistry();
    let seen: unknown = null;
    const remove = registry.register(manifest, (ctx) => {
      seen = ctx.config;
      return stubAdapter();
    });
    expect(registry.list("mailbox").map((entry) => entry.id)).toEqual(["fake-mail"]);
    expect(registry.find("fake-mail")?.allowedFor).toEqual(["cold", "replies"]);
    const adapter = registry.create("mailbox", "fake-mail", context({ pollSeconds: 90 }));
    expect(adapter.provider).toBe("google");
    expect(seen).toEqual({ pollSeconds: 90 });
    remove();
    expect(registry.find("fake-mail")).toBeNull();
  });

  it("refuses bad config, unknown ids, duplicate ids and malformed manifests", () => {
    const registry = createAdapterRegistry();
    registry.register(manifest, stubAdapter);
    expect(codeOf(() => registry.create("mailbox", "fake-mail", context({})))).toBe(
      "adapter.invalid_config",
    );
    expect(codeOf(() => registry.create("mailbox", "nope", context({})))).toBe("adapter.unknown");
    expect(codeOf(() => registry.register(manifest, stubAdapter))).toBe("adapter.invalid_manifest");
    expect(codeOf(() => registry.register({ ...manifest, id: "Bad Id" }, stubAdapter))).toBe(
      "adapter.invalid_manifest",
    );
    expect(
      codeOf(() => registry.register({ ...manifest, id: "other", provider: "yahoo" }, stubAdapter)),
    ).toBe("adapter.invalid_manifest");
  });

  it("D-008 refuses an adapter kind it does not know, such as an ESP; only mailbox adapters carry cold mail", () => {
    const registry = createAdapterRegistry();
    const esp = { ...manifest, id: "esp", kind: "esp" } as unknown as typeof manifest;
    expect(codeOf(() => registry.register(esp, stubAdapter))).toBe("adapter.invalid_manifest");
    expect(registry.list()).toEqual([]);
  });

  it("the API's registry holds the installed adapters: Gmail (T-025), SMTP and IMAP (T-026), Microsoft 365 (T-056), Slack (T-038), Exa (T-047), Hunter and ZeroBounce (T-050), HubSpot (T-062)", () => {
    expect(adapterRegistry.list().map((entry) => entry.id)).toEqual([
      "gmail",
      "smtp-imap",
      "graph",
      "slack-webhook",
      "exa",
      "hunter",
      "zerobounce",
      "hubspot",
    ]);
    expect(adapterRegistry.list("mailbox").map((entry) => entry.id)).toEqual([
      "gmail",
      "smtp-imap",
      "graph",
    ]);
  });
});
