/**
 * Buffers the bytes a client writes and hands them out as CRLF lines or as
 * counted literals (IMAP `{n}`), and runs a session's handlers one at a time
 * even when they are async.
 */

const CR = 13;
const LF = 10;

export class LineBuffer {
  #bytes = new Uint8Array(0);

  push(chunk: Uint8Array): void {
    const next = new Uint8Array(this.#bytes.length + chunk.length);
    next.set(this.#bytes);
    next.set(chunk, this.#bytes.length);
    this.#bytes = next;
  }

  /** The next line without its CRLF, or null until one is complete. */
  line(): string | null {
    for (let i = 0; i < this.#bytes.length - 1; i += 1) {
      if (this.#bytes[i] === CR && this.#bytes[i + 1] === LF) {
        const text = new TextDecoder().decode(this.#bytes.subarray(0, i));
        this.#bytes = this.#bytes.slice(i + 2);
        return text;
      }
    }
    return null;
  }

  /** The next `count` bytes, or null until they have arrived. */
  take(count: number): Uint8Array | null {
    if (this.#bytes.length < count) return null;
    const taken = this.#bytes.slice(0, count);
    this.#bytes = this.#bytes.slice(count);
    return taken;
  }
}

/** Runs tasks strictly in order; a failing task does not stop the next. */
export class TaskQueue {
  #tail: Promise<void> = Promise.resolve();
  readonly #onError: (error: unknown) => void;

  constructor(onError: (error: unknown) => void) {
    this.#onError = onError;
  }

  run(task: () => void | Promise<void>): void {
    this.#tail = this.#tail.then(task).catch(this.#onError);
  }
}
