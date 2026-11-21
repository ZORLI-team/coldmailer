/**
 * Settings: developers' data (F-048): the workspace's webhook endpoints
 * with the event types offered, an endpoint's delivery log, the API keys
 * with the roles a key may take, and the changes, which refresh what they
 * touch once they land.
 */
import {
  useAddWebhookEndpoint,
  useCreateApiKey,
  useListApiKeys,
  useListWebhookDeliveries,
  useListWebhookEndpoints,
  useRemoveWebhookEndpoint,
  useReplayWebhookDelivery,
  useRevokeApiKey,
  useTestWebhookEndpoint,
  useUpdateWebhookEndpoint,
  type Schemas,
} from "@ce/client";
import { useSaaSWorkspaces } from "@buildbase/sdk/react";
import { useQueryClient } from "@tanstack/react-query";

export type WebhookEndpoint = Schemas.WebhookEndpoint;
export type WebhookDelivery = Schemas.WebhookDelivery;
export type ApiKey = Schemas.ApiKey;

function useWorkspaceChosen(): boolean {
  return useSaaSWorkspaces().currentWorkspace !== null;
}

export function useEndpoints() {
  return useListWebhookEndpoints({}, { enabled: useWorkspaceChosen() });
}

export function useDeliveries(endpointId: string | null) {
  return useListWebhookDeliveries(
    { path: { id: endpointId ?? "" }, query: {} },
    { enabled: useWorkspaceChosen() && endpointId !== null },
  );
}

export function useKeys() {
  return useListApiKeys({}, { enabled: useWorkspaceChosen() });
}

export function useDeveloperChanges() {
  const queryClient = useQueryClient();
  const refresh =
    (...keys: string[]) =>
    () =>
      Promise.all(keys.map((key) => queryClient.invalidateQueries({ queryKey: [key] })));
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
