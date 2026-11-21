/**
 * The signals that tell a machine from a person at a tracking host (F-047,
 * AC-F047-1), read from the versioned data file `signals.json`: privacy
 * relay networks (an open fetched through one moments after delivery is a
 * machine), image proxies (a person behind a mail provider's proxy),
 * security vendor networks and scanner user agents (always a machine), and
 * what an ordinary browser's user agent looks like. A network matches by
 * its AS numbers or by a user agent pattern; patterns are regular
 * expressions, matched ignoring case. Raise `version` whenever the file
 * changes: every label carries the version it was decided with.
 */
import { z } from "zod";
import { parseWith } from "../validation/index.ts";
import file from "./signals.json" with { type: "json" };

const pattern = z.string().min(1);
const network = z.strictObject({
  name: z.string().min(1),
  asns: z.array(z.number().int().positive()),
  userAgents: z.array(pattern),
});
const signalsSchema = z.strictObject({
  version: z.number().int().positive(),
  updated: z.iso.date(),
  relayNetworks: z.array(network),
  imageProxies: z.array(network),
  vendorNetworks: z.array(network),
  scannerUserAgents: z.array(pattern),
  browserUserAgents: z.array(pattern),
});
export type TrackingSignalsFile = z.infer<typeof signalsSchema>;

/** What a request to a tracking host said about its client, as stored. */
export interface SignalRequest {
  readonly userAgent: string | null;
  readonly asn: number | null;
}

/** Which signals of the file one request matches; a network by its name. */
export interface MatchedSignals {
  readonly relay: string | null;
  readonly imageProxy: string | null;
  readonly vendorNetwork: string | null;
  readonly scannerUserAgent: boolean;
  readonly browser: boolean;
}

interface CompiledNetwork {
  readonly name: string;
  readonly asns: ReadonlySet<number>;
  readonly userAgents: readonly RegExp[];
}

export interface TrackingSignals {
  readonly version: number;
  match(request: SignalRequest): MatchedSignals;
}

const compile = (source: string) => new RegExp(source, "i");
const compileNetwork = (each: z.infer<typeof network>): CompiledNetwork => ({
  name: each.name,
  asns: new Set(each.asns),
  userAgents: each.userAgents.map(compile),
});

function matching(networks: readonly CompiledNetwork[], request: SignalRequest): string | null {
  const { userAgent, asn } = request;
  const found = networks.find(
    (each) =>
      (asn !== null && each.asns.has(asn)) ||
      (userAgent !== null && each.userAgents.some((re) => re.test(userAgent))),
  );
  return found?.name ?? null;
}

/** Signals from a file's contents; throws a validation error when it is not one. */
export function trackingSignalsFrom(contents: unknown): TrackingSignals {
  const parsed = parseWith(signalsSchema, contents, { source: "tracking signals file" });
  const relays = parsed.relayNetworks.map(compileNetwork);
  const proxies = parsed.imageProxies.map(compileNetwork);
  const vendors = parsed.vendorNetworks.map(compileNetwork);
  const scanners = parsed.scannerUserAgents.map(compile);
  const browsers = parsed.browserUserAgents.map(compile);
  return Object.freeze({
    version: parsed.version,
    match(request: SignalRequest): MatchedSignals {
      const { userAgent } = request;
      const any = (list: readonly RegExp[]) =>
        userAgent !== null && list.some((re) => re.test(userAgent));
      return {
        relay: matching(relays, request),
        imageProxy: matching(proxies, request),
        vendorNetwork: matching(vendors, request),
        scannerUserAgent: any(scanners),
        browser: any(browsers),
      };
    },
  });
}

/** The signals of the data file shipped with this version. */
export const TRACKING_SIGNALS: TrackingSignals = trackingSignalsFrom(file);
