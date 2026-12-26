/**
 * Google's public signing keys, fetched from where Google publishes them and
 * kept in this isolate for as long as Google's Cache-Control allows. A key
 * id not in the kept set is fetched again once, so a key Google rotated in
 * is found at once, but at most once per GOOGLE_KEYS_REFETCH_MIN_SECONDS, so
 * tokens with made-up key ids cannot make every request download them.
 */
import { GOOGLE_KEYS_REFETCH_MIN_SECONDS } from "@ce/core/constants";
import { AppError } from "@ce/core/errors";
import { MS_PER_SECOND } from "@ce/core/time";
import { z } from "zod";
import { MAIL_ERRORS } from "../../contract/errors.ts";

export const GOOGLE_JWKS_URL = "https://www.googleapis.com/oauth2/v3/certs";

const jwkSchema = z.object({
  kid: z.string().min(1),
  kty: z.literal("RSA"),
  n: z.string().min(1),
  e: z.string().min(1),
});
export type GoogleKey = z.infer<typeof jwkSchema>;

const jwksSchema = z.object({ keys: z.array(z.unknown()) });

interface Kept {
  readonly keys: readonly GoogleKey[];
  readonly until: number;
  /** When these keys were downloaded. */
  readonly at: number;
}

const kept = new Map<typeof fetch, Kept>();

function maxAgeOf(response: Response): number {
  const match = /max-age=(\d+)/.exec(response.headers.get("cache-control") ?? "");
  return match?.[1] === undefined ? 0 : Number(match[1]);
}

async function download(fetcher: typeof fetch, now: number): Promise<Kept> {
  let response: Response;
  try {
    response = await fetcher(GOOGLE_JWKS_URL);
  } catch (error) {
    throw new AppError(MAIL_ERRORS.unavailable, {
      details: { source: "google certs" },
      cause: error,
    });
  }
  const body = jwksSchema.safeParse(await response.json().catch(() => null));
  if (!response.ok || !body.success)
    throw new AppError(MAIL_ERRORS.unavailable, { details: { source: "google certs" } });
  const keys = body.data.keys.flatMap((key) => {
    const parsed = jwkSchema.safeParse(key);
    return parsed.success ? [parsed.data] : [];
  });
  return { keys, until: now + maxAgeOf(response) * MS_PER_SECOND, at: now };
}

/** Google's key `kid`, or null when Google does not publish it. */
export async function googleKey(
  fetcher: typeof fetch,
  kid: string,
  now: number,
): Promise<GoogleKey | null> {
  const cached = kept.get(fetcher);
  const recent =
    cached !== undefined && now - cached.at < GOOGLE_KEYS_REFETCH_MIN_SECONDS * MS_PER_SECOND;
  if (cached !== undefined && (cached.until > now || recent)) {
    const known = cached.keys.find((key) => key.kid === kid);
    if (known !== undefined) return known;
    if (recent) return null;
  }
  const loaded = await download(fetcher, now);
  kept.set(fetcher, loaded);
  return loaded.keys.find((key) => key.kid === kid) ?? null;
}
