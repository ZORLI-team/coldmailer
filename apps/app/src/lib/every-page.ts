/**
 * Every page of a list the API answers 50 rows at a time (`next` names the
 * following page), for lists and pickers that show the workspace's whole
 * set: personas, offers, sequences and campaigns (CR-139). The answer has
 * the one page's shape, `{ items }`, so screens read it as before. The
 * query key starts with the operation's name, so the changes that refresh
 * that list refresh this too.
 */
import { useApiClient, type ApiError, type Schemas } from "@ce/client";
import { useQuery } from "@tanstack/react-query";
import { useWorkspaceChosen } from "./workspace-chosen.ts";

interface Page<Item> {
  readonly items: readonly Item[];
  readonly next: string | null;
}

export function useEveryPage<Item>(
  key: readonly unknown[],
  enabled: boolean,
  page: (cursor: string | null) => Promise<Page<Item>>,
) {
  const chosen = useWorkspaceChosen();
  // A failed page rejects with the API client's ApiError, as the generated hooks do.
  return useQuery<{ items: Item[] }, ApiError>({
    queryKey: [...key, "every-page"],
    enabled: chosen && enabled,
    queryFn: async () => {
      const items: Item[] = [];
      let cursor: string | null = null;
      do {
        const answer: Page<Item> = await page(cursor);
        items.push(...answer.items);
        cursor = answer.next;
      } while (cursor !== null);
      return { items };
    },
  });
}

const archivedQuery = (archived: boolean) => (archived ? { archived: "true" as const } : {});

export function useEveryPersona(archived = false, enabled = true) {
  const client = useApiClient();
  return useEveryPage<Schemas.PersonaSummary>(["listPersonas", archived], enabled, (after) =>
    client.call("listPersonas", {
      query: { ...archivedQuery(archived), ...(after === null ? {} : { after }) },
    }),
  );
}

export function useEveryOffer(archived = false, enabled = true) {
  const client = useApiClient();
  return useEveryPage<Schemas.OfferSummary>(["listOffers", archived], enabled, (before) =>
    client.call("listOffers", {
      query: { ...archivedQuery(archived), ...(before === null ? {} : { before }) },
    }),
  );
}

export function useEverySequence(archived = false, enabled = true) {
  const client = useApiClient();
  return useEveryPage<Schemas.SequenceSummary>(["listSequences", archived], enabled, (before) =>
    client.call("listSequences", {
      query: { ...archivedQuery(archived), ...(before === null ? {} : { before }) },
    }),
  );
}

export function useEveryCampaign(enabled = true) {
  const client = useApiClient();
  return useEveryPage<Schemas.CampaignSummary>(["listCampaigns"], enabled, (before) =>
    client.call("listCampaigns", { query: before === null ? {} : { before } }),
  );
}
