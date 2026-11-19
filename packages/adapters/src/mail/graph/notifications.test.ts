// T-056: what Graph POSTs to the webhooks: validation tokens, change and
// lifecycle notifications, the clientState check (AC-F044-3) and the
// recovery each lifecycle event asks for (AC-F044-2).
import { createFakeGraph } from "@ce/testing";
import { describe, expect, it } from "vitest";
import {
  clientStateMatches,
  graphValidationToken,
  hashClientState,
  lifecycleRecovery,
  newClientState,
  parseGraphNotifications,
} from "./notifications.ts";

const SAM = "sam@contoso.example";

async function subscribed(clientState: string) {
  const graph = createFakeGraph();
  graph.addAccount({ address: SAM });
  const { accessToken } = graph.grant(SAM);
  const response = await graph.fetch("https://graph.microsoft.com/v1.0/subscriptions", {
    method: "POST",
    headers: { authorization: `Bearer ${accessToken}`, "content-type": "application/json" },
    body: JSON.stringify({
      changeType: "created",
      notificationUrl: "https://api.example/v1/webhooks/graph/notifications",
      lifecycleNotificationUrl: "https://api.example/v1/webhooks/graph/lifecycle",
      resource: "me/mailFolders('inbox')/messages",
      expirationDateTime: new Date(Date.now() + 3_600_000).toISOString(),
      clientState,
    }),
  });
  const { id } = await response.json<{ id: string }>();
  return { graph, id };
}

describe("Graph notifications", () => {
  it("AC-F044-3 reads the validation token of a validation request, and nothing else", () => {
    const url =
      "https://api.example/v1/webhooks/graph/notifications?validationToken=Validation%3A%20abc";
    expect(graphValidationToken(url)).toBe("Validation: abc");
    expect(graphValidationToken("https://api.example/v1/webhooks/graph/notifications")).toBeNull();
    expect(graphValidationToken("https://api.example/n?validationToken=")).toBeNull();
  });

  it("AC-F044-3 trusts a notification only when its clientState hashes to the one kept", async () => {
    const clientState = newClientState();
    expect(clientState).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const kept = await hashClientState(clientState);
    expect(kept).not.toContain(clientState);
    const { graph, id } = await subscribed(clientState);
    await graph.deliver(
      SAM,
      "From: dana@prospect.example\r\nTo: sam@contoso.example\r\nSubject: Hi\r\n\r\nHello\r\n",
    );
    const [request] = graph.changeNotifications(SAM);
    const [notification] = parseGraphNotifications(await request?.json());
    expect(notification).toEqual({ kind: "change", subscriptionId: id, clientState });
    expect(await clientStateMatches(kept, notification?.clientState ?? null)).toBe(true);
    const [forged] = graph.changeNotifications(SAM, { clientState: "guessed" });
    const [bad] = parseGraphNotifications(await forged?.json());
    expect(await clientStateMatches(kept, bad?.clientState ?? null)).toBe(false);
    expect(await clientStateMatches(kept, null)).toBe(false);
    expect(() => parseGraphNotifications({ value: [] })).toThrow();
    expect(() => parseGraphNotifications("nonsense")).toThrow();
  });

  it("AC-F044-2 reads lifecycle events and leaves out ones it does not know", async () => {
    const { graph, id } = await subscribed("state");
    const request = graph.lifecycleNotification(id, "missed");
    expect(parseGraphNotifications(await request.json())).toEqual([
      { kind: "lifecycle", subscriptionId: id, clientState: "state", event: "missed" },
    ]);
    expect(
      parseGraphNotifications({ value: [{ subscriptionId: id, lifecycleEvent: "somethingNew" }] }),
    ).toEqual([]);
  });

  it("AC-F044-2 reauthorizationRequired reauthorizes; subscriptionRemoved recreates and reads; missed reads", () => {
    expect(lifecycleRecovery("reauthorizationRequired")).toEqual({
      readNow: false,
      subscription: "reauthorize",
    });
    expect(lifecycleRecovery("subscriptionRemoved")).toEqual({
      readNow: true,
      subscription: "recreate",
    });
    expect(lifecycleRecovery("missed")).toEqual({ readNow: true, subscription: "keep" });
  });
});
