/**
 * The typed API client (AC-F016-2, AC-F016-3). `client.call("listEvents",
 * { query })` sends the operation the generated table describes and answers
 * its typed output, or throws an ApiError. Every request carries the session
 * cookie, a fresh correlation id and, when the app has one, the workspace id.
 */
import {
  operations,
  type OperationId,
  type Operations,
  type OperationSpec,
} from "../generated/operations.ts";
import { ApiError, CLIENT_ERROR_CODES } from "../errors/api-error.ts";
import { errorFromAnswer } from "../errors/read-error.ts";
import { CORRELATION_HEADER, newCorrelationId } from "./correlation.ts";
import { buildRequest, type OperationInputShape } from "./request.ts";

export type OperationInput<Id extends OperationId> = Operations[Id]["input"];
export type OperationOutput<Id extends OperationId> = Operations[Id]["output"];

/** The field of its items a list lets a caller choose; never for another operation. */
type FieldOf<Input> = Input extends { query?: infer Query }
  ? NonNullable<Query> extends { fields?: infer Fields }
    ? NonNullable<Fields> extends readonly (infer Name)[]
      ? Name
      : never
    : never
  : never;
export type ItemField<Id extends OperationId> = FieldOf<OperationInput<Id>>;
/** The lists whose items can be read in part (CR-211). */
export type ListOperationId = {
  [Id in OperationId]: [ItemField<Id>] extends [never] ? never : Id;
}[OperationId];
/** The item with only the fields chosen, and its `id` when it has one. */
export type PickedItem<Item, Field> = Item extends unknown
  ? Pick<Item, Extract<Field | "id", keyof Item>>
  : never;
/** A list's answer with items of only the fields chosen. */
export type PickedOutput<Id extends ListOperationId, Field extends ItemField<Id>> =
  OperationOutput<Id> extends { items: readonly (infer Item)[] }
    ? Omit<OperationOutput<Id>, "items"> & { items: PickedItem<Item, Field>[] }
    : never;

export interface CallOptions {
  readonly signal?: AbortSignal;
  /** Send this correlation id instead of a new one, to tie requests together. */
  readonly correlationId?: string;
}

/** The input is optional when the operation needs nothing. */
export type CallArgs<Id extends OperationId> = Operations[Id]["inputRequired"] extends true
  ? [input: OperationInput<Id>, options?: CallOptions]
  : [input?: OperationInput<Id>, options?: CallOptions];

export type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

export interface ApiClientOptions {
  /** The API's base URL, from the app's /config.json. */
  readonly baseUrl: string;
  readonly fetch?: FetchLike;
  /** The BuildBase workspace the app acts in, sent as X-Workspace-Id. */
  readonly workspaceId?: () => string | null | undefined;
  readonly newCorrelationId?: () => string;
}

export interface ApiClient {
  readonly baseUrl: string;
  readonly call: <Id extends OperationId>(
    id: Id,
    ...args: CallArgs<Id>
  ) => Promise<OperationOutput<Id>>;
  /** Reads a list with only these fields of its items: `client.pick("listCompanies", ["name"])`. */
  readonly pick: <Id extends ListOperationId, const Field extends ItemField<Id>>(
    id: Id,
    fields: readonly Field[],
    ...args: CallArgs<Id>
  ) => Promise<PickedOutput<Id, Field>>;
  /** Sends the operation like `call` and answers its body as a Blob (a file to save). */
  readonly download: <Id extends OperationId>(id: Id, ...args: CallArgs<Id>) => Promise<Blob>;
}

const NO_CONTENT = 204;

function isAbort(error: unknown): boolean {
  return error instanceof Error && error.name === "AbortError";
}

const NOT_JSON = Symbol("not JSON");

/** The JSON body, undefined when empty, or NOT_JSON. */
async function readBody(response: Response): Promise<unknown> {
  const text = await response.text();
  if (text === "") return undefined;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return NOT_JSON;
  }
}

async function send(
  options: ApiClientOptions,
  id: OperationId,
  input: OperationInputShape,
  callOptions: CallOptions,
  asFile = false,
): Promise<unknown> {
  const spec: OperationSpec = operations[id];
  const correlationId =
    callOptions.correlationId ?? (options.newCorrelationId ?? newCorrelationId)();
  const { url, init } = buildRequest(spec, input, {
    baseUrl: options.baseUrl,
    correlationId,
    workspaceId: options.workspaceId?.() ?? null,
    signal: callOptions.signal,
  });
  let response: Response;
  try {
    response = await (options.fetch ?? globalThis.fetch)(url, init);
  } catch (cause) {
    if (isAbort(cause)) throw cause;
    throw new ApiError({
      code: CLIENT_ERROR_CODES.networkFailed,
      kind: "retryable",
      message: "The API could not be reached.",
      status: 0,
      correlationId,
      operationId: id,
      cause,
    });
  }
  if (asFile && response.ok) return await response.blob();
  const body = response.status === NO_CONTENT ? undefined : await readBody(response);
  if (response.ok && body !== NOT_JSON) return body;
  const answered = response.headers.get(CORRELATION_HEADER) ?? correlationId;
  throw errorFromAnswer({
    status: response.status,
    body,
    correlationId: answered,
    operationId: id,
  });
}

export function createApiClient(options: ApiClientOptions): ApiClient {
  return {
    baseUrl: options.baseUrl,
    call: async <Id extends OperationId>(id: Id, ...args: CallArgs<Id>) => {
      const [input, callOptions] = args;
      const output = await send(options, id, input ?? {}, callOptions ?? {});
      return output as OperationOutput<Id>;
    },
    pick: async <Id extends ListOperationId, const Field extends ItemField<Id>>(
      id: Id,
      fields: readonly Field[],
      ...args: CallArgs<Id>
    ) => {
      const [input = {}, callOptions] = args;
      const { query, ...rest }: OperationInputShape = input;
      const asked = { ...rest, query: { ...query, fields: fields.map(String) } };
      return (await send(options, id, asked, callOptions ?? {})) as PickedOutput<Id, Field>;
    },
    download: async <Id extends OperationId>(id: Id, ...args: CallArgs<Id>) => {
      const [input, callOptions] = args;
      return (await send(options, id, input ?? {}, callOptions ?? {}, true)) as Blob;
    },
  };
}
