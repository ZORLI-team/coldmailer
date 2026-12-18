/** Helpers the webhooks tests share: an endpoint added as an admin would, its delivery log, the receiver's headers. */
import { expect } from "vitest";
import { call, member, provisionedWorkspace, receiver, send, type As } from "./webhooks-api.ts";

export const HOOK = "https://hooks.brightside.example/coldmailer";
export const HOUR = 3_600_000;

export interface EndpointJson {
  id: string;
  url: string;
  events: string[];
  enabled: boolean;
  failingSince: number | null;
  disabledReason: "failing" | null;
  secretLast4: string;
}
export interface DeliveryJson {
  id: string;
  eventId: string;
  eventType: string;
  status: string;
  attempts: number;
  responseStatus: number | null;
  error: string | null;
  replayOf: string | null;
  nextAttemptAt: number | null;
}

export async function added(as: As, events: string[] = ["campaign.launched"], url = HOOK) {
  const response = await send("POST", "/v1/webhook-endpoints", as, {
    url,
    events,
    description: "CRM",
  });
  expect(response.status).toBe(201);
  return response.json<{ endpoint: EndpointJson; secret: string }>();
}

export async function deliveriesOf(as: As, endpointId: string) {
  const response = await call(`/v1/webhook-endpoints/${endpointId}/deliveries`, as);
  expect(response.status).toBe(200);
  return (await response.json<{ items: DeliveryJson[]; next: string | null }>()).items;
}

export async function setUp() {
  const { workspaceId } = await provisionedWorkspace();
  const as = member(workspaceId);
  return { workspaceId, as };
}

export function headerOf(index: number, name: string): string {
  return receiver.received[index]?.headers[name.toLowerCase()] ?? "";
}

export async function endpointOf(as: As, id: string): Promise<EndpointJson | undefined> {
  const response = await call("/v1/webhook-endpoints", as);
  expect(response.status).toBe(200);
  return (await response.json<{ items: EndpointJson[] }>()).items.find((each) => each.id === id);
}
