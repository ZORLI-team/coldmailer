/**
 * Settings: developers' data (F-048): the workspace's webhook endpoints
 * with the event types offered, an endpoint's delivery log, the API keys
 * with the roles a key may take, and the changes, which refresh what they
 * touch once they land.
 */
import {
  useAddWebhookEndpoint,
  useApiClient,
  useCreateApiKey,
  useListApiKeys,
  useListWebhookEndpoints,
  useRemoveWebhookEndpoint,
  useReplayWebhookDelivery,
  useRevokeApiKey,
  useTestWebhookEndpoint,
  useUpdateWebhookEndpoint,
  type Schemas,
} from "@ce/client";
import { useWorkspaceChosen } from "../../../lib/workspace-chosen.ts";
import { pageFrom, useNextPages } from "../../../lib/next-pages.ts";
import { useRefresher } from "../../../lib/refresh.ts";

export type WebhookEndpoint = Schemas.WebhookEndpoint;
export type WebhookDelivery = Schemas.WebhookDelivery;
export type ApiKey = Schemas.ApiKey;

export function useEndpoints() {
  return useListWebhookEndpoints({}, { enabled: useWorkspaceChosen() });
}

export function useDeliveries(endpointId: string) {
  const client = useApiClient();
  return useNextPages<WebhookDelivery>(["listWebhookDeliveries", endpointId], (cursor) =>
    client.call("listWebhookDeliveries", { path: { id: endpointId }, query: pageFrom(cursor) }),
  );
}

export function useKeys() {
  return useListApiKeys({}, { enabled: useWorkspaceChosen() });
}

export function useDeveloperChanges() {
  const refresh = useRefresher();
  const endpoints = refresh("listWebhookEndpoints", "listWebhookDeliveries");
  const keys = refresh("listApiKeys");
  return {
    addEndpoint: useAddWebhookEndpoint({ onSuccess: endpoints }),
    updateEndpoint: useUpdateWebhookEndpoint({ onSuccess: endpoints }),
    removeEndpoint: useRemoveWebhookEndpoint({ onSuccess: endpoints }),
    testEndpoint: useTestWebhookEndpoint({ onSuccess: endpoints }),
    replay: useReplayWebhookDelivery({ onSuccess: endpoints }),
    createKey: useCreateApiKey({ onSuccess: keys }),
    revokeKey: useRevokeApiKey({ onSuccess: keys }),
  };
}

export type DeveloperChanges = ReturnType<typeof useDeveloperChanges>;
