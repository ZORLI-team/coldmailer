/**
 * In-memory TCP sockets shaped like Workers' `connect()` from
 * `cloudflare:sockets`: `readable`, `writable`, `opened`, `closed`,
 * `close()` and `startTls()`. TLS is simulated: a socket opened with
 * `secureTransport: "on"` is encrypted from the first byte, a `starttls`
 * one after `startTls()`, an `off` one never. The server side of each
 * connection is a protocol session (SMTP or IMAP) fed with the bytes the
 * client writes.
 */

export type SecureTransport = "off" | "on" | "starttls";

export interface FakeSocketAddress {
  hostname: string;
  port: number;
}

export interface FakeSocketOptions {
  secureTransport?: SecureTransport;
  allowHalfOpen?: boolean;
}

export interface FakeSocket {
  readonly readable: ReadableStream<Uint8Array>;
  readonly writable: WritableStream<Uint8Array>;
  readonly opened: Promise<{ remoteAddress: string }>;
  readonly closed: Promise<void>;
  close(): Promise<void>;
  startTls(): FakeSocket;
}

/** What a protocol session sees of its connection. */
export interface Wire {
  /** True once the connection is encrypted. */
  readonly secure: boolean;
  /** True while a STARTTLS upgrade is possible. */
  readonly canUpgrade: boolean;
  send(data: string | Uint8Array): void;
  end(): void;
}

export interface Session {
  /** Called once the connection is open: send the greeting. */
  start(): void;
  /** Bytes the client wrote. */
  receive(bytes: Uint8Array): void;
}

const encoder = new TextEncoder();

/**
 * Opens a socket whose server side is `makeSession(wire)`. `refuse` makes
 * the connection fail to open, as an unknown host or a closed port does.
 */
export function openFakeSocket(
  address: FakeSocketAddress,
  transport: SecureTransport,
  makeSession: ((wire: Wire) => Session) | null,
  onUpgrade: () => void,
): FakeSocket {
  let reader: ReadableStreamDefaultController<Uint8Array> | null = null;
  let secure = transport === "on";
  let upgraded = false;
  let ended = false;
  let resolveClosed: () => void = () => undefined;
  const closed = new Promise<void>((resolve) => (resolveClosed = resolve));

  const wire: Wire = {
    get secure() {
      return secure;
    },
    get canUpgrade() {
      return transport === "starttls" && !upgraded;
    },
    send(data) {
      if (!ended) reader?.enqueue(typeof data === "string" ? encoder.encode(data) : data);
    },
    end() {
      if (ended) return;
      ended = true;
      reader?.close();
      resolveClosed();
    },
  };
  const session = makeSession?.(wire) ?? null;

  const build = (): FakeSocket => {
    const readable = new ReadableStream<Uint8Array>({
      start(controller) {
        reader = controller;
        if (session === null) controller.error(new Error("connection refused"));
      },
    });
    const writable = new WritableStream<Uint8Array>({
      write(chunk) {
        if (ended) throw new Error("socket closed");
        session?.receive(chunk);
      },
    });
    return {
      readable,
      writable,
      opened:
        session === null
          ? Promise.reject(new Error(`connect failed: ${address.hostname}:${address.port}`))
          : Promise.resolve({ remoteAddress: `${address.hostname}:${address.port}` }),
      closed,
      close: () => {
        wire.end();
        return closed;
      },
      startTls() {
        if (!wire.canUpgrade || ended) throw new Error("startTls needs a starttls socket");
        upgraded = true;
        secure = true;
        reader?.close();
        onUpgrade();
        return build();
      },
    };
  };

  const socket = build();
  socket.opened.catch(() => {
    resolveClosed();
  });
  if (session !== null)
    queueMicrotask(() => {
      session.start();
    });
  return socket;
}
