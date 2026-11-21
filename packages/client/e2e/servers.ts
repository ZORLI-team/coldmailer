/**
 * Two local servers for the browser checks: an app origin serving a page with
 * the bundled client, and a mocked API on another port (the same site, as
 * the app and API share a registrable domain) that answers CORS the way the
 * API Worker does: credentials allowed for the app origin only, the
 * Content-Type, X-Correlation-Id and X-Workspace-Id request headers, and
 * X-Correlation-Id exposed.
 */
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

export interface SeenRequest {
  readonly method: string;
  readonly path: string;
  readonly cookie: string | null;
  readonly correlationId: string | null;
  readonly workspaceId: string | null;
}

export interface Servers {
  readonly appOrigin: string;
  readonly apiOrigin: string;
  readonly seen: SeenRequest[];
  close(): Promise<void>;
}

const ALLOWED_HEADERS = "Content-Type, X-Correlation-Id, X-Workspace-Id";
const SESSION = "ce_session=e2e-session";

async function bundleClient(): Promise<string> {
  const result = await build({
    entryPoints: [fileURLToPath(new URL("./browser-entry.ts", import.meta.url))],
    bundle: true,
    format: "iife",
    globalName: "ceClient",
    platform: "browser",
    write: false,
  });
  return result.outputFiles[0]?.text ?? "";
}

function listen(server: Server): Promise<number> {
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      resolve((server.address() as AddressInfo).port);
    });
  });
}

function header(request: IncomingMessage, name: string): string | null {
  const value = request.headers[name];
  return typeof value === "string" ? value : null;
}

function answer(response: ServerResponse, status: number, body: unknown, extra = {}): void {
  response.writeHead(status, { "Content-Type": "application/json", ...extra });
  response.end(JSON.stringify(body));
}

function apiHandler(appOrigin: () => string, seen: SeenRequest[]) {
  return (request: IncomingMessage, response: ServerResponse) => {
    const path = new URL(request.url ?? "/", "http://localhost").pathname;
    const cors =
      header(request, "origin") === appOrigin() && !path.startsWith("/no-cors")
        ? {
            "Access-Control-Allow-Origin": appOrigin(),
            "Access-Control-Allow-Credentials": "true",
            "Access-Control-Expose-Headers": "X-Correlation-Id",
            Vary: "Origin",
          }
        : {};
    if (request.method === "OPTIONS") {
      response.writeHead(204, {
        ...cors,
        "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE",
        "Access-Control-Allow-Headers": ALLOWED_HEADERS,
      });
      response.end();
      return;
    }
    const correlationId = header(request, "x-correlation-id");
    const cookie = header(request, "cookie");
    seen.push({
      method: request.method ?? "",
      path,
      cookie,
      correlationId,
      workspaceId: header(request, "x-workspace-id"),
    });
    const headers = { ...cors, "X-Correlation-Id": correlationId ?? "" };
    if (path === "/v1/auth/verify") {
      answer(
        response,
        200,
        { session: { signedIn: true } },
        {
          ...headers,
          "Set-Cookie": `${SESSION}; Path=/; HttpOnly; SameSite=Lax`,
        },
      );
      return;
    }
    if (path === "/v1/auth/session" && cookie?.includes(SESSION) === true) {
      answer(response, 200, { session: { signedIn: true } }, headers);
      return;
    }
    answer(
      response,
      401,
      {
        error: {
          code: "auth.signed_out",
          kind: "permanent",
          message: "Sign in to continue.",
          details: {},
          correlationId: correlationId ?? "",
        },
      },
      headers,
    );
  };
}

export async function startServers(): Promise<Servers> {
  const script = await bundleClient();
  const seen: SeenRequest[] = [];
  let appOrigin = "";
  const app = createServer((_request, response) => {
    response.writeHead(200, { "Content-Type": "text/html" });
    response.end(`<!doctype html><title>client</title><script>${script}</script>`);
  });
  const api = createServer(apiHandler(() => appOrigin, seen));
  appOrigin = `http://localhost:${await listen(app)}`;
  const apiOrigin = `http://localhost:${await listen(api)}`;
  return {
    appOrigin,
    apiOrigin,
    seen,
    close: async () => {
      await Promise.all(
        [app, api].map((server) => new Promise((resolve) => server.close(resolve))),
      );
    },
  };
}
