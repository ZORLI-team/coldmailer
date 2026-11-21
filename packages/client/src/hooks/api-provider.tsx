/**
 * Puts the API client in React context, so the generated hooks reach the API
 * the app configured from /config.json. The app wraps it in React Query's
 * QueryClientProvider.
 */
import { createContext, useContext, type ReactNode } from "react";
import { ApiError, CLIENT_ERROR_CODES } from "../errors/api-error.ts";
import type { ApiClient } from "../http/client.ts";

const ApiClientContext = createContext<ApiClient | null>(null);

export interface ApiClientProviderProps {
  readonly client: ApiClient;
  readonly children?: ReactNode;
}

export function ApiClientProvider({ client, children }: ApiClientProviderProps): ReactNode {
  return <ApiClientContext.Provider value={client}>{children}</ApiClientContext.Provider>;
}

/** The client from the nearest ApiClientProvider; throws `client.provider_missing` without one. */
export function useApiClient(): ApiClient {
  const client = useContext(ApiClientContext);
  if (client === null)
    throw new ApiError({
      code: CLIENT_ERROR_CODES.providerMissing,
      kind: "permanent",
      message: "Wrap the app in ApiClientProvider before using the API hooks.",
      status: 0,
    });
  return client;
}
