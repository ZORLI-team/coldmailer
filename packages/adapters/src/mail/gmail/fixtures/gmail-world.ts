/**
 * A fake Google with one connected Gmail mailbox and the adapter over it,
 * for the Gmail adapter's tests and its contract harness. Fake values only;
 * no Google host is reached (the fake answers Google's hosts in-process).
 */
import { createFakeGmail, FakeClock, type FakeGmail } from "@ce/testing";
import { gmailControls } from "../../contract/fixtures/fake-worlds.ts";
import type { MailboxContractHarness, MailboxContractWorld } from "../../contract/test/index.ts";
import { createGmailAdapter, type GmailMailboxAdapter } from "../adapter.ts";
import type { GmailConfig } from "../manifest.ts";

export const SAM = "sam@trybrightside.example";
export const START = Date.UTC(2026, 10, 16, 9);

export interface GmailWorld extends MailboxContractWorld {
  readonly adapter: GmailMailboxAdapter;
  readonly gmail: FakeGmail;
  readonly clock: FakeClock;
}

export function gmailWorld(config: GmailConfig = { pushTopic: null }): GmailWorld {
  const clock = new FakeClock(START);
  const gmail = createFakeGmail({ clock });
  gmail.addAccount({ address: SAM, name: "Sam Rivera" });
  const tokens = gmail.grant(SAM);
  const adapter = createGmailAdapter({
    mailbox: { id: "mbx_fake", address: SAM },
    config,
    credentials: { kind: "oauth", accessToken: () => Promise.resolve(tokens.accessToken) },
    fetch: gmail.fetch,
    connect: () => {
      throw new Error("Gmail never opens a TCP socket");
    },
    now: () => clock.now(),
  });
  return {
    ...gmailControls(gmail, SAM),
    adapter,
    gmail,
    clock,
    secrets: [tokens.accessToken, tokens.refreshToken],
    close: () => Promise.resolve(),
  };
}

export function gmailHarness(): MailboxContractHarness {
  return {
    name: "Gmail",
    provider: "google",
    providerThreads: true,
    setup: () => Promise.resolve(gmailWorld()),
  };
}
