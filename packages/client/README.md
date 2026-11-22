# @ce/client

The typed API client generated from `apps/api/openapi.json`, plus React Query hooks (F-016). MIT licensed (decision D-015).

- **May import:** Types from `@ce/core`.
- **Commands:** `pnpm generate` (regenerate `src/generated/` after the API's `openapi.json` changes; from the root, `pnpm --filter @ce/client generate`), `pnpm test` (fails while the generated files are stale, so `pnpm verify` does too).

## Use

```tsx
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ApiClientProvider, createApiClient, useListEvents, isApiError } from "@ce/client";

const client = createApiClient({ baseUrl: config.apiBaseUrl, workspaceId: () => currentWorkspace });
// <QueryClientProvider client={new QueryClient()}><ApiClientProvider client={client}>…

const events = useListEvents({ query: { type: "message.received" } });
// events.isPending, events.error (an ApiError: code, kind, status, details, correlationId), events.data
```

- One hook per operation: `use<OperationId>`. `GET` operations are queries keyed by `apiQueryKey(id, input)`; the others are mutations (`mutate(input)`, `mutate({})` when the operation takes nothing).
- `client.call(id, input)` answers the operation's typed output or throws an `ApiError`. Every request sends the session cookie (`credentials: "include"`), a fresh `cor_` id in `X-Correlation-Id` and, when given, `X-Workspace-Id`.
- Errors keep the API's AppError `code` and `kind`; the client adds `client.network_failed`, `client.unexpected_response` and `client.provider_missing`.

The import rules are enforced by `pnpm lint`; see `docs/ARCHITECTURE.md` and `packages/config/README.md`.
