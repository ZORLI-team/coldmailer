/**
 * How the send interface reaches mail providers: this Worker's `fetch` for
 * HTTP APIs (Gmail) and Workers' TCP `connect` for SMTP and IMAP. Only the
 * adapters in `@ce/adapters` use them. The Workers tests put the fakes from
 * `@ce/testing` in their place, so no test reaches a real mail host.
 */
import type { TcpConnect } from "@ce/adapters";
import { connect } from "cloudflare:sockets";
import { timedFetch } from "../../observability/outgoing.ts";

export interface MailNetwork {
  readonly fetch: typeof fetch;
  readonly connect: TcpConnect;
}

const WORKER_NETWORK: MailNetwork = Object.freeze({
  // Gmail, Graph and their token endpoints: never wait on a provider for ever (CR-123, API-2).
  fetch: timedFetch((input: RequestInfo | URL, init?: RequestInit) => fetch(input, init)),
  connect: ((address, options) => connect(address, options)) satisfies TcpConnect,
});

let current: MailNetwork = WORKER_NETWORK;

export function mailNetwork(): MailNetwork {
  return current;
}

/** Replaces the network; answers the previous one. Tests only. */
export function setMailNetwork(next: MailNetwork): MailNetwork {
  const previous = current;
  current = next;
  return previous;
}
