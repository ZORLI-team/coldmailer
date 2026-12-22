/**
 * The BuildBase facade on the running Worker: BuildBase's public details
 * from the setup state, its client secret and org API token from the
 * instance vault (where first-run setup saved them, CR-025 item 4), the
 * session cache in KV and every call carrying the correlation id.
 */
import { AppError } from "@ce/core/errors";
import type { Logger } from "@ce/core/logger";
import type { WorkerBindings } from "../../config/index.ts";
import { workerSecretsOf } from "../../config/index.ts";
import { createEventRuntime } from "../../events/runtime.ts";
import { correlatedFetch, type Fetch } from "../../observability/index.ts";
import {
  BUILDBASE_API_TOKEN,
  BUILDBASE_CLIENT_SECRET,
  SETUP_ERRORS,
  setupOf,
  type BuildBasePublic,
  type Setup,
} from "../setup/index.ts";
import { createVault } from "../vault/index.ts";
import { createBuildBaseHttp } from "./http.ts";
import { exchangeServiceToken } from "./service-exchange.ts";
import { createServiceSessions, type ServiceSession } from "./service-session.ts";
import { kvSessionCache } from "./session-cache.ts";
import { createSessions, type Sessions } from "./sessions.ts";

let clock: () => number = Date.now;

/** Replaces the facade's clock; answers the previous one. Tests only. */
export function setBuildBaseClock(next: () => number): () => number {
  const previous = clock;
  clock = next;
  return previous;
}

export interface BuildBaseFacade {
  setup: Setup;
  /** BuildBase's public details from setup (`setup.required` before setup). */
  server(): Promise<BuildBasePublic>;
  sessions(): Promise<Sessions>;
  /** The client secret, for the code exchange only. */
  clientSecret(): Promise<string>;
  /** The service credential for background work (AC-F011-3): the org API token, never a person's session. */
  serviceSession(): Promise<ServiceSession>;
}

/** The facade for one request or job; `env` holds MASTER_KEY for the vault. */
export function buildBaseOf(
  env: WorkerBindings,
  logger: Logger,
  fetchImpl?: Fetch,
): BuildBaseFacade {
  const now = () => clock();
  const setup = setupOf(env, logger);
  const send = fetchImpl ?? correlatedFetch(logger.correlationId);
  const runtime = createEventRuntime(env);
  const { MASTER_KEY } = workerSecretsOf(env);
  const vault = createVault({ db: runtime.db, env: { MASTER_KEY }, now });
  const secret = async (name: string) => (await vault.forInstance().get(name)).reveal();

  let server: Promise<BuildBasePublic> | undefined;
  const readServer = async () => {
    const { state } = await setup.store.read();
    if (state.buildbase === null) throw new AppError(SETUP_ERRORS.required);
    return state.buildbase;
  };
  const serverOnce = () => (server ??= readServer());
  const httpOnce = async () => createBuildBaseHttp(await serverOnce(), send);

  return Object.freeze({
    setup,
    server: serverOnce,
    async sessions() {
      return createSessions({ http: await httpOnce(), cache: kvSessionCache(env.CACHE, now), now });
    },
    clientSecret: () => secret(BUILDBASE_CLIENT_SECRET),
    async serviceSession() {
      const { serverUrl, orgId } = await serverOnce();
      const sessions = createServiceSessions({
        apiToken: () => secret(BUILDBASE_API_TOKEN),
        now,
        account: `${serverUrl}|${orgId}`,
        exchange: (token) => exchangeServiceToken(serverUrl, token, send),
      });
      return sessions.current();
    },
  } satisfies BuildBaseFacade);
}
