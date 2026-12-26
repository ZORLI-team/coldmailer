// CR-228: the app's shared helpers for words, copying and reading a change again.
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { useRefresher } from "../src/lib/refresh.ts";
import { wordsOf } from "../src/messages/fill.ts";

describe("shared helpers of the app", () => {
  it("CR-228 reads one words file and fills its placeholders", () => {
    const word = wordsOf({ hello: "Hello {name}", count: "{count} {count|email|emails}" });
    expect(word("hello", { name: "Priya" })).toBe("Hello Priya");
    expect(word("count", { count: 1 })).toBe("1 email");
    expect(word("count", { count: 2 })).toBe("2 emails");
  });

  it("CR-228 a change is over only when what it made out of date was read again", async () => {
    const queryClient = new QueryClient();
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
    const { result } = renderHook(() => useRefresher(), { wrapper });
    await result.current("listOffers", "getOffer")();
    expect(invalidate.mock.calls.map(([filters]) => filters?.queryKey)).toEqual([
      ["listOffers"],
      ["getOffer"],
    ]);
  });
});
