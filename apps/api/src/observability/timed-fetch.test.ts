import { describe, expect, it } from "vitest";
import { timedFetch } from "./outgoing.ts";

describe("outbound calls", () => {
  it("CR-123 API-2 every call carries a deadline, and a caller's own signal still ends it", async () => {
    const seen: (AbortSignal | null | undefined)[] = [];
    const fetchImpl = (_input: RequestInfo | URL, init?: RequestInit) => {
      seen.push(init?.signal);
      return Promise.resolve(new Response("ok"));
    };
    const send = timedFetch(fetchImpl);
    await send("https://api.example.test/one");
    expect(seen[0]).toBeInstanceOf(AbortSignal);
    expect(seen[0]?.aborted).toBe(false);

    const own = new AbortController();
    await send("https://api.example.test/two", { signal: own.signal });
    own.abort();
    expect(seen[1]?.aborted).toBe(true);
  });
});
