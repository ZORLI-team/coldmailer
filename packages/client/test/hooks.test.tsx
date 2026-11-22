// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, expectTypeOf, it } from "vitest";
import type { ApiError } from "../src/errors/api-error.ts";
import {
  useGetEvent,
  useListEvents,
  useReplayDeadLetter,
  useSignOut,
} from "../src/generated/hooks.ts";
import type { Schemas } from "../src/generated/index.ts";
import { createApiClient } from "../src/http/client.ts";
import { ApiClientProvider, useApiClient } from "../src/hooks/api-provider.tsx";
import { apiQueryKey } from "../src/hooks/query-hook.ts";
import { API_BASE, apiError, json, mockApi, type MockApi } from "./fixtures/mock-api.ts";

const page = { items: [], nextCursor: null };

function setup(api: MockApi) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const client = createApiClient({ baseUrl: API_BASE, fetch: api.fetch });
  const wrapper = ({ children }: { children?: ReactNode }) => (
    <QueryClientProvider client={queryClient}>
      <ApiClientProvider client={client}>{children}</ApiClientProvider>
    </QueryClientProvider>
  );
  return { queryClient, wrapper };
}

afterEach(cleanup);

describe("query hooks", () => {
  it("AC-F016-2 a query hook shows loading, then its typed data", async () => {
    let answer: (value: Response) => void = () => undefined;
    const api = mockApi().on("GET /v1/events", () => new Promise((resolve) => (answer = resolve)));
    const { wrapper } = setup(api);
    const { result } = renderHook(() => useListEvents({ query: { limit: 10 } }), { wrapper });
    expect(result.current.isPending).toBe(true);
    expect(result.current.data).toBeUndefined();
    await waitFor(() => {
      expect(api.requests).toHaveLength(1);
    });
    answer(json(page));
    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });
    expect(result.current.data).toEqual(page);
    expect(result.current.error).toBeNull();
    expectTypeOf(result.current.data).toEqualTypeOf<Schemas.EventPage | undefined>();
    expectTypeOf(result.current.error).toEqualTypeOf<ApiError | null>();
  });

  it("AC-F016-2 a query hook shows the error state with the API's code mapped to an ApiError", async () => {
    const api = mockApi().on("GET /v1/events/evt_missing", () => apiError(404, "event.not_found"));
    const { wrapper } = setup(api);
    const { result } = renderHook(() => useGetEvent({ path: { id: "evt_missing" } }), { wrapper });
    await waitFor(() => {
      expect(result.current.isError).toBe(true);
    });
    expect(result.current.error).toMatchObject({
      code: "event.not_found",
      kind: "permanent",
      status: 404,
    });
    expect(result.current.data).toBeUndefined();
  });

  it("AC-F016-3 hook requests send credentials and a correlation id", async () => {
    const api = mockApi().on("GET /v1/events", () => json(page));
    const { wrapper } = setup(api);
    const { result } = renderHook(() => useListEvents(), { wrapper });
    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });
    expect(api.requests[0]?.init.credentials).toBe("include");
    expect(api.requests[0]?.headers.get("X-Correlation-Id")).toMatch(/^cor_/);
    expect(api.requests[0]?.init.signal).toBeInstanceOf(AbortSignal);
  });

  it("keys queries by operation and input, so the app can invalidate them", async () => {
    const api = mockApi().on("GET /v1/events", () => json(page));
    const { queryClient, wrapper } = setup(api);
    const { result } = renderHook(() => useListEvents({ query: { type: "message.received" } }), {
      wrapper,
    });
    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });
    expect(apiQueryKey("listEvents", { query: { type: "message.received" } })).toEqual([
      "listEvents",
      { query: { type: "message.received" } },
    ]);
    await act(() => queryClient.invalidateQueries({ queryKey: ["listEvents"] }));
    await waitFor(() => {
      expect(api.requests).toHaveLength(2);
    });
  });

  it("names the missing provider with client.provider_missing", () => {
    expect(() => renderHook(() => useApiClient())).toThrow(
      expect.objectContaining({ code: "client.provider_missing" }),
    );
  });
});

describe("mutation hooks", () => {
  it("AC-F016-2 a mutation hook shows pending, then its data", async () => {
    const deadLetter = { deadLetter: { id: "evt_1:notify" } };
    const api = mockApi().on("POST /v1/dead-letters/evt_1%3Anotify/replay", () =>
      json(deadLetter, 202),
    );
    const { wrapper } = setup(api);
    const { result } = renderHook(() => useReplayDeadLetter(), { wrapper });
    expect(result.current.isIdle).toBe(true);
    act(() => {
      result.current.mutate({ path: { id: "evt_1:notify" } });
    });
    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });
    expect(result.current.data).toEqual(deadLetter);
  });

  it("AC-F016-2 a mutation hook shows the error state with a typed ApiError", async () => {
    const api = mockApi().on("POST /v1/auth/signout", () =>
      apiError(503, "dependency.unavailable", { kind: "retryable" }),
    );
    const { wrapper } = setup(api);
    const { result } = renderHook(() => useSignOut(), { wrapper });
    act(() => {
      result.current.mutate({});
    });
    await waitFor(() => {
      expect(result.current.isError).toBe(true);
    });
    expect(result.current.error).toMatchObject({ code: "dependency.unavailable", retryable: true });
  });
});
