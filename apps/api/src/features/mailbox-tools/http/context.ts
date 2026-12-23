/**
 * The mailbox tools' context for one request (CR-163): the signed-in member,
 * the send interface's context on this request's logger, and the person's
 * own sign-in address, the only one a test email goes to. An API key has no
 * person behind it, so it is refused a test email (`auth.signed_out`).
 */
import type { Context } from "hono";
import { workerEnv } from "../../../config/index.ts";
import { currentSession } from "../../../http/routes/auth/current.ts";
import type { AppEnv } from "../../../http/types.ts";
import { coordinatorOverrides } from "../../../objects/mailbox-coordinator/overrides.ts";
import { sendContextFor, type SendContext } from "../../send/index.ts";

export type OwnAddress = (c: Context<AppEnv>) => Promise<string>;

let ownAddress: OwnAddress = async (c) => (await currentSession(c)).user.email;

/** Replaces how the person's own address is read; answers the previous way. Tests only. */
export function setOwnAddress(next: OwnAddress): OwnAddress {
  const previous = ownAddress;
  ownAddress = next;
  return previous;
}

export const ownAddressOf: OwnAddress = (c) => ownAddress(c);

export async function sendContextOf(c: Context<AppEnv>): Promise<SendContext> {
  const env = await workerEnv();
  const overrides = coordinatorOverrides();
  const context = sendContextFor(
    { ...env, ...c.env, MASTER_KEY: overrides.masterKey ?? env.MASTER_KEY },
    {
      // No link is written into a test, so nothing points at the API.
      baseUrl: new URL(c.req.url).origin,
      correlationId: c.get("correlationId"),
      runtime: {
        ...overrides.runtime,
        ...(overrides.now === undefined ? {} : { now: overrides.now }),
      },
    },
  );
  return { ...context, logger: c.get("logger") };
}
