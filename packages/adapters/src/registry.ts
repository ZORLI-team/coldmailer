/**
 * The adapter registry (docs/ARCHITECTURE.md, extension points): every
 * adapter plugs in with one `registerAdapter(manifest, factory)` line at the
 * bottom of this file. A manifest says what the adapter is (id, kind, the
 * provider it speaks to), what it needs (a config schema, the vault secrets
 * it reads, the OAuth scopes it asks for) and what it may be used for.
 *
 * D-008: cold mail goes out only through mailbox adapters, so only a
 * `mailbox` adapter may list `cold` in `allowedFor`; an ESP or any other
 * kind that tries is refused when it registers.
 */
import { AppError, defineErrorCode } from "@ce/core/errors";
import { z } from "zod";
import type { MailboxAdapter, MailboxAdapterContext } from "./mail/contract/types.ts";
import { MAIL_PROVIDERS } from "./mail/contract/types.ts";
import { createGmailAdapter, gmailManifest } from "./mail/gmail/index.ts";
import { createGraphAdapter, graphManifest } from "./mail/graph/index.ts";
import { createSmtpImapAdapter, smtpImapManifest } from "./mail/smtp-imap/index.ts";
import { createSlackAdapter } from "./integrations/slack/adapter.ts";
import { slackManifest } from "./integrations/slack/manifest.ts";
import type { NotifierAdapter, NotifierAdapterContext } from "./integrations/slack/types.ts";
import { createExaAdapter, exaManifest } from "./discovery/exa/index.ts";
import type { DiscoveryAdapter, DiscoveryAdapterContext } from "./discovery/types.ts";
import { createHunterAdapter, hunterManifest } from "./finders/hunter/index.ts";
import type { FinderAdapter, FinderAdapterContext } from "./finders/types.ts";
import { createZeroBounceAdapter, zeroBounceManifest } from "./verifiers/zerobounce/index.ts";
import type { VerifierAdapter, VerifierAdapterContext } from "./verifiers/types.ts";
import { createHubSpotAdapter, hubspotManifest } from "./integrations/hubspot/index.ts";
import type { CrmAdapter, CrmAdapterContext } from "./integrations/hubspot/types.ts";

/** What each kind of adapter builds, and what its factory is given. Later kinds add an entry. */
export interface AdapterKinds {
  mailbox: { adapter: MailboxAdapter; context: MailboxAdapterContext };
  /** Posts notices to a place a workspace chose (T-038: Slack incoming webhooks). */
  notifier: { adapter: NotifierAdapter; context: NotifierAdapterContext };
  /** Suggests companies for a search, with the workspace's own key (T-047: Exa). */
  discovery: { adapter: DiscoveryAdapter; context: DiscoveryAdapterContext };
  /** Names one person's likely address at a domain, with the workspace's own key (T-050: Hunter). */
  finder: { adapter: FinderAdapter; context: FinderAdapterContext };
  /** Says whether an address's mailbox exists, with the workspace's own key (T-050: ZeroBounce). */
  verifier: { adapter: VerifierAdapter; context: VerifierAdapterContext };
  /** Syncs interested replies to a CRM and reads its do-not-contact domains, with the workspace's own key (T-062: HubSpot). */
  crm: { adapter: CrmAdapter; context: CrmAdapterContext };
}
export type AdapterKind = keyof AdapterKinds;
export const ADAPTER_KINDS = Object.freeze([
  "mailbox",
  "notifier",
  "discovery",
  "finder",
  "verifier",
  "crm",
] as const satisfies readonly AdapterKind[]);

/**
 * cold: first emails and sequence steps; replies: answers in a thread; notices: product notices to
 * members; discovery: suggesting companies to import; finding: naming a person's address; verifying:
 * checking that an address's mailbox exists; crm: recording interested replies in a CRM and reading
 * its do-not-contact domains.
 */
export const ADAPTER_USES = Object.freeze([
  "cold",
  "replies",
  "notices",
  "discovery",
  "finding",
  "verifying",
  "crm",
] as const);
export type AdapterUse = (typeof ADAPTER_USES)[number];

const PROVIDER_IDS: Readonly<Record<AdapterKind, readonly string[]>> = {
  mailbox: MAIL_PROVIDERS,
  notifier: ["slack"],
  discovery: ["exa"],
  finder: ["hunter"],
  verifier: ["zerobounce"],
  crm: ["hubspot"],
};
/** D-008: the kinds that may carry cold mail. */
const COLD_KINDS: readonly string[] = ["mailbox"];

export const ADAPTER_ERRORS = Object.freeze({
  invalidManifest: defineErrorCode("adapter.invalid_manifest", {
    kind: "permanent",
    status: 500,
    description: "An adapter's manifest is malformed, or its id is registered twice.",
  }),
  unknown: defineErrorCode("adapter.unknown", {
    kind: "permanent",
    status: 404,
    description: "No adapter with that id is installed on this server.",
  }),
  invalidConfig: defineErrorCode("adapter.invalid_config", {
    kind: "permanent",
    status: 422,
    description: "The adapter's settings do not match what it expects.",
  }),
});

const manifestSchema = z
  .strictObject({
    id: z.string().regex(/^[a-z][a-z0-9-]*$/),
    kind: z.enum(ADAPTER_KINDS),
    /** The provider it speaks to; for mailbox adapters, a `mailboxes.provider` value. */
    provider: z.string().regex(/^[a-z][a-z0-9_]*$/),
    /** A short name for settings screens. */
    name: z.string().min(1),
    configSchema: z.custom<z.ZodType>((value) => value instanceof z.ZodType),
    /** Vault entries it reads (names, never values). */
    secrets: z.array(z.string().min(1)),
    /** OAuth scopes it asks for. */
    scopes: z.array(z.string().min(1)),
    allowedFor: z.array(z.enum(ADAPTER_USES)).min(1),
  })
  .refine((manifest) => PROVIDER_IDS[manifest.kind].includes(manifest.provider), {
    message: "Unknown provider for this kind of adapter.",
    path: ["provider"],
  })
  .refine(
    (manifest) => COLD_KINDS.includes(manifest.kind) || !manifest.allowedFor.includes("cold"),
    {
      message: "Only mailbox adapters carry cold mail (D-008).",
      path: ["allowedFor"],
    },
  );

export interface AdapterManifest<Kind extends AdapterKind = AdapterKind, Config = unknown> {
  readonly id: string;
  readonly kind: Kind;
  readonly provider: string;
  readonly name: string;
  readonly configSchema: z.ZodType<Config>;
  readonly secrets: readonly string[];
  readonly scopes: readonly string[];
  readonly allowedFor: readonly AdapterUse[];
}

/** Builds the adapter from its context; the context's `config` is already parsed. */
export type AdapterFactory<Kind extends AdapterKind, Config = unknown> = (
  context: AdapterKinds[Kind]["context"] & { readonly config: Config },
) => AdapterKinds[Kind]["adapter"];

interface Entry {
  /** The kind, as text: the registry compares it with the kind asked for. */
  readonly kind: string;
  readonly manifest: AdapterManifest;
  readonly factory: (context: never) => unknown;
}

export interface AdapterRegistry {
  /** Adds an adapter; answers a function that removes it again (for tests). */
  register<Kind extends AdapterKind, Config>(
    manifest: AdapterManifest<Kind, Config>,
    factory: AdapterFactory<Kind, Config>,
  ): () => void;
  /** Manifests of the installed adapters, of one kind if asked, in registration order. */
  list<Kind extends AdapterKind>(kind?: Kind): readonly AdapterManifest<Kind>[];
  find(id: string): AdapterManifest | null;
  /** Builds the adapter `id` of kind `kind`, parsing `context.config` with its config schema. */
  create<Kind extends AdapterKind>(
    kind: Kind,
    id: string,
    context: AdapterKinds[Kind]["context"],
  ): AdapterKinds[Kind]["adapter"];
}

export function createAdapterRegistry(): AdapterRegistry {
  const entries = new Map<string, Entry>();
  return Object.freeze({
    register<Kind extends AdapterKind, Config>(
      manifest: AdapterManifest<Kind, Config>,
      factory: AdapterFactory<Kind, Config>,
    ) {
      const parsed = manifestSchema.safeParse(manifest);
      if (!parsed.success || entries.has(manifest.id))
        throw new AppError(ADAPTER_ERRORS.invalidManifest, {
          details: { id: manifest.id, issues: parsed.error?.issues.map((i) => i.message) ?? [] },
        });
      const entry: Entry = {
        kind: manifest.kind,
        manifest: Object.freeze({ ...manifest }),
        factory,
      };
      entries.set(manifest.id, entry);
      return () => {
        if (entries.get(manifest.id) === entry) entries.delete(manifest.id);
      };
    },
    list<Kind extends AdapterKind>(kind?: Kind) {
      return [...entries.values()]
        .filter((entry) => kind === undefined || entry.kind === kind)
        .map((entry) => entry.manifest as AdapterManifest<Kind>);
    },
    find: (id: string) => entries.get(id)?.manifest ?? null,
    create<Kind extends AdapterKind>(
      kind: Kind,
      id: string,
      context: AdapterKinds[Kind]["context"],
    ) {
      const entry = entries.get(id);
      if (entry === undefined || entry.kind !== kind)
        throw new AppError(ADAPTER_ERRORS.unknown, { details: { id, kind } });
      const config = entry.manifest.configSchema.safeParse(context.config);
      if (!config.success)
        throw new AppError(ADAPTER_ERRORS.invalidConfig, {
          details: { id, issues: config.error.issues.map((issue) => issue.path.join(".")) },
        });
      const factory = entry.factory as (
        context: AdapterKinds[Kind]["context"],
      ) => AdapterKinds[Kind]["adapter"];
      return factory({ ...context, config: config.data });
    },
  });
}

/** The registry the API uses. */
export const adapterRegistry = createAdapterRegistry();

/** Adds an adapter to the API's registry. */
export const registerAdapter: AdapterRegistry["register"] = (manifest, factory) =>
  adapterRegistry.register(manifest, factory);

// Installed adapters, one line each (T-025 Gmail, T-026 SMTP and IMAP, T-056 Microsoft 365, T-038 Slack, T-047 Exa,
// T-050 Hunter and ZeroBounce, T-062 HubSpot).
registerAdapter(gmailManifest, createGmailAdapter);
registerAdapter(smtpImapManifest, createSmtpImapAdapter);
registerAdapter(graphManifest, createGraphAdapter);
registerAdapter(slackManifest, createSlackAdapter);
registerAdapter(exaManifest, createExaAdapter);
registerAdapter(hunterManifest, createHunterAdapter);
registerAdapter(zeroBounceManifest, createZeroBounceAdapter);
registerAdapter(hubspotManifest, createHubSpotAdapter);
