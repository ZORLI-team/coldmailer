/**
 * A fake Microsoft 365 with one connected mailbox and the Graph adapter over
 * it, for the adapter's tests and its contract harness (the suite's world
 * controls over the fake Graph). Fake values only; no Microsoft host is
 * reached (the fake answers Microsoft's hosts in-process).
 */
import { createFakeGraph, FakeClock, type FakeGraph } from "@ce/testing";
import type {
  ContractFailure,
  MailboxContractHarness,
  MailboxContractWorld,
} from "../../contract/test/index.ts";
import { createGraphAdapter, type GraphMailboxAdapter } from "../adapter.ts";

export const SAM = "sam@contoso.example";
export const START = Date.UTC(2026, 10, 19, 9);

const GRAPH_STATUS = { unauthorized: 401, rate_limited: 429, unavailable: 503 } as const;

export interface GraphWorld extends MailboxContractWorld {
  readonly adapter: GraphMailboxAdapter;
  readonly graph: FakeGraph;
  readonly clock: FakeClock;
}

export function graphWorld(): GraphWorld {
  const clock = new FakeClock(START);
  const graph = createFakeGraph({ clock });
  graph.addAccount({ address: SAM, name: "Sam Rivera" });
  const tokens = graph.grant(SAM);
  const adapter = createGraphAdapter({
    mailbox: { id: "mbx_fake", address: SAM },
    config: {},
    credentials: { kind: "oauth", accessToken: () => Promise.resolve(tokens.accessToken) },
    fetch: graph.fetch,
    connect: () => {
      throw new Error("Graph never opens a TCP socket");
    },
    now: () => clock.now(),
  });
  return {
    address: SAM,
    deliver: async (raw) => {
      await graph.deliver(SAM, raw);
    },
    submitted: () => Promise.resolve(graph.submitted(SAM)),
    sentFolder: () => Promise.resolve(graph.folder(SAM, "sentitems")),
    threadOf: (messageId) =>
      Promise.resolve(graph.findByMessageId(SAM, messageId)?.conversationId ?? null),
    expireCursors: () => {
      graph.expireDelta(SAM);
      return Promise.resolve();
    },
    failNext: (failure: ContractFailure) => {
      graph.failNext(GRAPH_STATUS[failure]);
    },
    insecureConnections: () => graph.requests.filter((request) => !request.secure).length,
    adapter,
    graph,
    clock,
    secrets: [tokens.accessToken, tokens.refreshToken],
    close: () => Promise.resolve(),
  };
}

export function graphHarness(): MailboxContractHarness {
  return {
    name: "Microsoft 365",
    provider: "microsoft",
    providerThreads: true,
    setup: () => Promise.resolve(graphWorld()),
  };
}
