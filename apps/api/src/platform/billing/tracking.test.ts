// T-064: tracking gated by the plan in hosted mode (AC-F050-3; CR-087's
// follow-up): a workspace that turned tracking on sends tracked links only
// while its plan turns on the `tracking` feature. Emails go to the fake SMTP
// server with the one send function; fake hosts and a fake clock.
import { describe, expect, it } from "vitest";
import {
  deliveredText,
  followUp,
  sendContext,
  sentId,
  tokensIn,
  trackedWorkspace,
  useTracking,
} from "../../features/tracking/fixtures/tracking.ts";
import { trackingSettingsOf } from "../../features/tracking/settings.ts";
import { consumer } from "../../features/inbound/fixtures/inbound.ts";
import { createLogger } from "@ce/core/logger";
import { useHostedBilling } from "./fixtures/hosted.ts";

useTracking();
const hosted = useHostedBilling();

const quiet = () => createLogger({ correlationId: "cor_test", sink: () => undefined });

describe("tracking in hosted mode", () => {
  it("AC-F050-3 a plan without tracking sends links untouched, even when the workspace turned tracking on", async () => {
    const t = hosted();
    t.fake.setPlan(t.buildBaseId, { planSlug: "free", features: {}, limits: {} });
    const { workspaceId, mailbox, host } = await trackedWorkspace({ clicks: true });
    expect(await trackingSettingsOf(consumer(), quiet(), workspaceId)).toMatchObject({
      enabled: false,
      clicks: true,
    });
    await sentId(sendContext(), followUp(mailbox));
    const text = await deliveredText(mailbox);
    expect(text).toContain("https://brightside.example/case-study");
    expect(tokensIn(text, host.hostname, "/c/")).toEqual([]);
  });

  it("AC-F050-3 a plan with tracking tracks as the workspace says", async () => {
    hosted();
    const { workspaceId, mailbox, host } = await trackedWorkspace({ clicks: true });
    expect(await trackingSettingsOf(consumer(), quiet(), workspaceId)).toMatchObject({
      enabled: true,
    });
    await sentId(sendContext(), followUp(mailbox));
    expect(tokensIn(await deliveredText(mailbox), host.hostname, "/c/")).toHaveLength(2);
  });

  it("AC-F050-3 when the plan cannot be read, nothing is tracked and the email still goes", async () => {
    const t = hosted();
    t.fake.state.workspaces.delete(t.buildBaseId);
    const { mailbox, host } = await trackedWorkspace({ clicks: true });
    await sentId(sendContext(), followUp(mailbox));
    expect(tokensIn(await deliveredText(mailbox), host.hostname, "/c/")).toEqual([]);
  });
});
