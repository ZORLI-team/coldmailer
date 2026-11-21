/**
 * Serves the built site (dist/) on a free local port for the browser checks,
 * the way Workers static assets would: /path/ serves /path/index.html, and
 * anything missing gets 404.html with status 404.
 */
import { existsSync, readFileSync, statSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const DIST = fileURLToPath(new URL("../dist", import.meta.url));
const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css",
  ".js": "text/javascript",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".woff2": "font/woff2",
  ".txt": "text/plain",
};

/** The file a request path maps to, or undefined when there is none. */
function fileFor(pathname: string): string | undefined {
  const path = normalize(decodeURIComponent(pathname)).replace(/^(\.\.[/\\])+/, "");
  const candidates = [join(DIST, path), join(DIST, path, "index.html")];
  return candidates.find((file) => existsSync(file) && statSync(file).isFile());
}

/** A running server and its origin. */
export interface SiteServer {
  origin: string;
  close: () => Promise<void>;
}

/** Starts the server on 127.0.0.1 and a free port. */
export async function serveSite(): Promise<SiteServer> {
  const server: Server = createServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://localhost");
    const found = fileFor(url.pathname);
    const file = found ?? join(DIST, "404.html");
    response.writeHead(found ? 200 : 404, {
      "content-type": TYPES[extname(file)] ?? "application/octet-stream",
    });
    response.end(readFileSync(file));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  return {
    origin: `http://127.0.0.1:${port}`,
    close: () =>
      new Promise((resolve) => {
        server.close(() => {
          resolve();
        });
      }),
  };
}
