import { isWebhookEvent, parseWebhookEvent, verifyWebhookSignature } from "@buildbase/sdk";
import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import { createFakeBuildBase, signWebhook } from "../src/buildbase/index.ts";
import { systemClock, unixSeconds } from "../src/clock/index.ts";

describe("fake BuildBase webhooks signer", () => {
  it("signs deliveries the SDK verifies and parses", async () => {
    const fake = createFakeBuildBase();
    const signed = await fake.webhooks.sign("workspace.member_added", { workspaceId: "w1" });
    const headers = signed.headers;

    expect(isWebhookEvent(headers["x-buildbase-event"] ?? "")).toBe(true);
    expect(
      verifyWebhookSignature({
        body: signed.body,
        signature: headers["x-buildbase-signature"] ?? "",
        timestamp: headers["x-buildbase-timestamp"] ?? "",
        secret: fake.config.webhookSecret,
      }),
    ).toBe(true);
    const event = parseWebhookEvent({
      body: signed.body,
      signature: headers["x-buildbase-signature"] ?? "",
      timestamp: headers["x-buildbase-timestamp"] ?? "",
      secret: fake.config.webhookSecret,
    });
    expect(event).toMatchObject({
      id: headers["x-buildbase-event-id"],
      event: "workspace.member_added",
      data: { workspaceId: "w1" },
    });
  });

  it("produces signatures the SDK rejects when the body, secret or age is wrong", async () => {
    const signed = await signWebhook({
      secret: "s1",
      event: "workspace.created",
      data: {},
      id: "evt_1",
      timestamp: unixSeconds(systemClock),
    });
    const check = (body: string, secret: string, timestamp: string) =>
      verifyWebhookSignature({
        body,
        secret,
        timestamp,
        signature: signed.headers["x-buildbase-signature"] ?? "",
      });
    const timestamp = signed.headers["x-buildbase-timestamp"] ?? "";

    expect(check(signed.body, "s1", timestamp)).toBe(true);
    expect(check(`${signed.body} `, "s1", timestamp)).toBe(false);
    expect(check(signed.body, "s2", timestamp)).toBe(false);
    const old = await signWebhook({
      secret: "s1",
      event: "workspace.created",
      data: {},
      id: "evt_1",
      timestamp: 1,
    });
    expect(
      verifyWebhookSignature({
        body: old.body,
        secret: "s1",
        timestamp: "1",
        signature: old.headers["x-buildbase-signature"] ?? "",
      }),
    ).toBe(false);
  });

  it("delivers a signed webhook to a receiver in-process", async () => {
    const fake = createFakeBuildBase();
    const received: string[] = [];
    const receiver = new Hono().post("/webhooks/buildbase", async (c) => {
      received.push(`${c.req.header("x-buildbase-event") ?? ""} ${await c.req.text()}`);
      return c.body(null, 204);
    });

    const response = await fake.webhooks.send(
      (request) => receiver.fetch(request),
      "workspace.created",
      { workspaceId: "w1" },
    );
    expect(response.status).toBe(204);
    expect(received[0]?.startsWith("workspace.created {")).toBe(true);
  });
});
