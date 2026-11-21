/**
 * A fake webhook receiver on localhost for the browser checks and
 * screenshots (F-048): it records every POST (headers and body) and
 * answers 200. The API Worker under `wrangler dev` delivers to it; no real
 * host is reached.
 */
import { createHmac } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";

export interface Received {
  headers: Record<string, string>;
  body: string;
}

export interface WebhookReceiver {
  url: string;
  received: Received[];
  close: () => Promise<void>;
}

export async function startWebhookReceiver(): Promise<WebhookReceiver> {
  const received: Received[] = [];
  const server = createServer((request: IncomingMessage, response: ServerResponse) => {
    let body = "";
    request.setEncoding("utf8");
    request.on("data", (chunk: string) => (body += chunk));
    request.on("end", () => {
      const headers: Record<string, string> = {};
      for (const [name, value] of Object.entries(request.headers))
        if (typeof value === "string") headers[name] = value;
      received.push({ headers, body });
      response.writeHead(200, { "Content-Type": "text/plain" });
      response.end("ok");
    });
  });
  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", resolve);
  });
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${String(port)}/hooks/coldmailer`,
    received,
    close: () =>
      new Promise((resolve) => {
        server.close(() => {
          resolve();
        });
      }),
  };
}

/** Whether `delivery` is signed with `secret` as the API documents: v1= HMAC-SHA256 of `<timestamp>.<body>`. */
export function signedWith(delivery: Received, secret: string): boolean {
  const timestamp = delivery.headers["coldmailer-timestamp"] ?? "";
  const expected = createHmac("sha256", secret)
    .update(`${timestamp}.${delivery.body}`)
    .digest("hex");
  return delivery.headers["coldmailer-signature"] === `v1=${expected}`;
}
