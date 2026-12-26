/**
 * Reading again what a change made out of date (CR-228): the API's
 * operations by name, `listOffers`. A change awaits it, so its button stays
 * busy until the screen shows the change.
 */
import { useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";

/** For a hook with several changes: `refresher("listOffers")` is the callback of one. */
export function useRefresher() {
  const queryClient = useQueryClient();
  return useCallback(
    (...operations: readonly string[]) =>
      () =>
        Promise.all(
          operations.map((operation) => queryClient.invalidateQueries({ queryKey: [operation] })),
        ),
    [queryClient],
  );
}

export function useRefresh(...operations: readonly string[]) {
  return useRefresher()(...operations);
}
