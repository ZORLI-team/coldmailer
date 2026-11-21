/**
 * Do-not-contact domains (AC-F036-2): an import drops every company whose
 * domain a do-not-contact list holds. The lists are kept by the features
 * that own them (campaigns and company ownership, T-053, import theirs from
 * a CSV or a CRM, AC-F042-3), which add a lookup here with
 * `doNotContactLists.define(...)`. A domain any lookup names is dropped.
 */
import type { ScopedRepository } from "@ce/db";

export interface DoNotContactList {
  /** Stable name, such as `dnc_domains`. */
  readonly name: string;
  /** Which of these domains (lower case) the workspace may not contact. */
  blocked(workspace: ScopedRepository, domains: readonly string[]): Promise<ReadonlySet<string>>;
}

export interface DoNotContactLists {
  /** Adds a list; answers a function that removes it again. */
  define(list: DoNotContactList): () => void;
  blocked(workspace: ScopedRepository, domains: readonly string[]): Promise<ReadonlySet<string>>;
}

export function createDoNotContactLists(): DoNotContactLists {
  const lists = new Map<string, DoNotContactList>();
  return Object.freeze({
    define(list: DoNotContactList) {
      lists.set(list.name, list);
      return () => {
        if (lists.get(list.name) === list) lists.delete(list.name);
      };
    },
    async blocked(workspace: ScopedRepository, domains: readonly string[]) {
      const all = new Set<string>();
      if (domains.length === 0) return all;
      for (const list of lists.values())
        for (const domain of await list.blocked(workspace, domains)) all.add(domain);
      return all;
    },
  });
}

/** The do-not-contact lists imports ask. Later features add theirs. */
export const doNotContactLists = createDoNotContactLists();
