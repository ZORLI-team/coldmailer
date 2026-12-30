/**
 * Where the context layers that other features own come from. Drafting
 * builds rules, the signature, the thread and triage itself; the rest are
 * kept by features that come later, which add a source here with
 * `draftingSources.define(layer, name, load)`: offers (T-043) the offer
 * facts and approved answers, the voice settings the tone guide and banned
 * phrases, sequences (T-049) the angle, research (T-048) the company brief
 * and evidence ranked best first, prospects (T-047) the contact, workspace
 * memory its items by similarity, and the scheduling settings the booking
 * link, and account memory (CR-124) the company's commitments, notes and
 * relationships, and attributes (CR-127) the values set on the company,
 * the contact and the sending member. Until a source is defined its layer is empty (or, for the contact,
 * read from the prospect's own email). The first source that answers wins.
 */
import type { Id } from "@ce/core/ids";
import type { OfferAim } from "@ce/core/offers";
import type { ScopedRepository } from "@ce/db";
import type {
  AccountCommitment,
  AccountLayer,
  AngleLayer,
  AttributesLayer,
  ContactLayer,
  EvidenceItem,
  MemoryItem,
  OfferFact,
  SchedulingLayer,
  VoiceLayer,
} from "./layers.ts";

/** What a source is asked about: the thread being answered. */
export interface SourceRequest {
  readonly repository: ScopedRepository;
  readonly workspaceId: Id<"ws">;
  readonly mailboxId: Id<"mbx">;
  readonly threadId: Id<"thr">;
  readonly contactId: Id<"ct"> | null;
  readonly companyId: Id<"co"> | null;
  /** The prospect's address, lower case. */
  readonly prospectAddress: string;
  /** The questions triage read in the reply, for memory and answers that match them. */
  readonly questions: readonly string[];
}

/** What each source answers; labels (E1, F1) are added by drafting. */
export interface SourceAnswers {
  readonly voice: Pick<VoiceLayer, "tone" | "bannedPhrases">;
  readonly offer: {
    readonly name: string;
    readonly productUrl: string | null;
    readonly pricingPublished: boolean;
    /** What the offer is for (CR-254); left out, it sells. */
    readonly aim?: OfferAim;
    readonly facts: readonly Omit<OfferFact, "label">[];
  };
  readonly angle: AngleLayer;
  readonly company: {
    readonly name: string;
    readonly brief: string | null;
    /** Best first; drafting keeps the top EVIDENCE_TOP_K when the context is too long. */
    readonly evidence: readonly Omit<EvidenceItem, "label">[];
  };
  readonly contact: ContactLayer;
  /** Most similar first; drafting keeps MEMORY_TOP_K. */
  readonly memory: { readonly items: readonly MemoryItem[] };
  readonly scheduling: SchedulingLayer;
  /** Newest first; drafting labels the commitments A1, A2... (CR-124). */
  readonly account: Omit<AccountLayer, "commitments"> & {
    readonly commitments: readonly Omit<AccountCommitment, "label">[];
  };
  /** The company's, the contact's and the sender's, at most DRAFT_ATTRIBUTES_MAX (CR-127). */
  readonly attributes: AttributesLayer;
}
export type SourceLayer = keyof SourceAnswers;

export type SourceLoader<Layer extends SourceLayer> = (
  request: SourceRequest,
) => Promise<SourceAnswers[Layer] | null>;

export interface DraftingSources {
  /** Adds a source for one layer; answers a function that removes it again. */
  define<Layer extends SourceLayer>(
    layer: Layer,
    name: string,
    load: SourceLoader<Layer>,
  ): () => void;
  load<Layer extends SourceLayer>(
    layer: Layer,
    request: SourceRequest,
  ): Promise<SourceAnswers[Layer] | null>;
}

type AnyLoader = (request: SourceRequest) => Promise<unknown>;

export function createDraftingSources(): DraftingSources {
  const byLayer = new Map<SourceLayer, Map<string, AnyLoader>>();
  return Object.freeze({
    define<Layer extends SourceLayer>(layer: Layer, name: string, load: SourceLoader<Layer>) {
      const loaders = byLayer.get(layer) ?? new Map<string, AnyLoader>();
      byLayer.set(layer, loaders);
      loaders.set(name, load);
      return () => {
        if (loaders.get(name) === load) loaders.delete(name);
      };
    },
    async load<Layer extends SourceLayer>(layer: Layer, request: SourceRequest) {
      for (const load of byLayer.get(layer)?.values() ?? []) {
        const answer = (await load(request)) as SourceAnswers[Layer] | null;
        if (answer !== null) return answer;
      }
      return null;
    },
  });
}

/** The sources drafting reads. Later features add theirs. */
export const draftingSources = createDraftingSources();
