/**
 * A fake webhook receiver standing in for the endpoint's server: it records
 * every request (address, headers, body) and answers the statuses it is
 * told to (or its host always gives), 200 by default; `unreachable` throws as an unknown host would.
 * No real host is reached.
 */
export interface Received {
  url: string;
  headers: Record<string, string>;
  body: string;
}

export function createReceiver() {
  const received: Received[] = [];
  const answers: (number | "unreachable")[] = [];
  /** Hosts that always answer the same, whatever is queued in `answer`. */
  const byHost = new Map<string, number>();
  return {
    received,
    byHost,
    /** The answers of the next requests, in order; 200 once they run out. */
    answer(...next: (number | "unreachable")[]) {
      answers.push(...next);
    },
    reset() {
      received.length = 0;
      answers.length = 0;
      byHost.clear();
    },
    async fetch(input: string, init?: RequestInit): Promise<Response> {
      const request = new Request(input, init);
      received.push({
        url: request.url,
        headers: Object.fromEntries(request.headers),
        body: await request.text(),
      });
      const answer = byHost.get(new URL(request.url).hostname) ?? answers.shift() ?? 200;
      if (answer === "unreachable") throw new TypeError("fetch failed");
      return new Response([204, 205, 304].includes(answer) ? null : "ok", { status: answer });
    },
  };
}

export type Receiver = ReturnType<typeof createReceiver>;
