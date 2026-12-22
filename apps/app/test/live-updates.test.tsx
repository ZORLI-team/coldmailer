// CR-123 PERF-14: after the live socket is lost, the one that opens again
// asks the inbox to refresh (changes made meanwhile were never sent); a
// planned renewal (close code 4001) does not.
import { ApiClientProvider, type ApiClient } from "@ce/client";
import { LIVE_RENEW_CLOSE_CODE } from "@ce/core/constants";
import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useLiveUpdates } from "../src/routes/inbox/components/use-live-updates.ts";

class FakeSocket extends EventTarget {
  static opened: FakeSocket[] = [];
  constructor(readonly url: string) {
    super();
    FakeSocket.opened.push(this);
  }
  open() {
    this.dispatchEvent(new Event("open"));
  }
  lose(code: number) {
    this.dispatchEvent(Object.assign(new Event("close"), { code }));
  }
  close() {
    return undefined;
  }
}

const client = {
  baseUrl: "https://api.example.test",
  call: () => Promise.resolve({ url: "/v1/live?ticket=t" }),
} as unknown as ApiClient;

const wrapper = ({ children }: { children: ReactNode }) => (
  <ApiClientProvider client={client}>{children}</ApiClientProvider>
);

async function flush() {
  await act(async () => {
    await vi.runAllTimersAsync();
  });
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  FakeSocket.opened = [];
});

describe("live inbox updates", () => {
  it("CR-123 PERF-14 refreshes once a lost socket is back, not after a planned renewal", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("WebSocket", FakeSocket);
    const onReconnect = vi.fn();
    renderHook(
      () => {
        useLiveUpdates("ws-1", () => undefined, onReconnect);
      },
      { wrapper },
    );
    await flush();
    FakeSocket.opened[0]?.open();
    expect(onReconnect).not.toHaveBeenCalled();

    FakeSocket.opened[0]?.lose(LIVE_RENEW_CLOSE_CODE);
    await flush();
    FakeSocket.opened[1]?.open();
    expect(onReconnect).not.toHaveBeenCalled();

    FakeSocket.opened[1]?.lose(1006);
    await flush();
    FakeSocket.opened[2]?.open();
    expect(onReconnect).toHaveBeenCalledTimes(1);
  });
});
