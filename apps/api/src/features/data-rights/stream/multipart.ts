/**
 * An R2 multipart upload as a byte sink (T-083): bytes are gathered into one
 * part of EXPORT_PART_BYTES and uploaded when it is full, so the Worker holds
 * at most one part, never the whole object. R2 wants every part but the last
 * the same size, so parts are cut at exactly that size. When a write fails
 * the caller aborts the upload, so no partial object is left.
 */
import type { ByteSink } from "./zip-stream.ts";

export class MultipartSink implements ByteSink {
  readonly #upload: R2MultipartUpload;
  /** The size of every part but the last (R2 asks at least 5 MiB). */
  readonly #partBytes: number;
  readonly #parts: R2UploadedPart[] = [];
  #buffer: Uint8Array;
  #filled = 0;
  #total = 0;

  private constructor(upload: R2MultipartUpload, partBytes: number) {
    this.#upload = upload;
    this.#partBytes = partBytes;
    this.#buffer = new Uint8Array(partBytes);
  }

  /** Starts a multipart upload of `key`. */
  static async open(
    bucket: R2Bucket,
    key: string,
    options: R2MultipartOptions,
    partBytes: number,
  ): Promise<MultipartSink> {
    return new MultipartSink(await bucket.createMultipartUpload(key, options), partBytes);
  }

  /** Bytes written so far. */
  get bytes(): number {
    return this.#total;
  }

  /** Parts uploaded so far. */
  get parts(): number {
    return this.#parts.length;
  }

  async #uploadPart(): Promise<void> {
    const part = this.#buffer.subarray(0, this.#filled);
    this.#parts.push(await this.#upload.uploadPart(this.#parts.length + 1, part));
    this.#buffer = new Uint8Array(this.#partBytes);
    this.#filled = 0;
  }

  async write(bytes: Uint8Array): Promise<void> {
    this.#total += bytes.length;
    let at = 0;
    while (at < bytes.length) {
      const taken = Math.min(bytes.length - at, this.#buffer.length - this.#filled);
      this.#buffer.set(bytes.subarray(at, at + taken), this.#filled);
      this.#filled += taken;
      at += taken;
      if (this.#filled === this.#buffer.length) await this.#uploadPart();
    }
  }

  /** Uploads what is left as the last part and completes the object. */
  async complete(): Promise<R2Object> {
    if (this.#filled > 0 || this.#parts.length === 0) await this.#uploadPart();
    return await this.#upload.complete(this.#parts);
  }

  /** Aborts the upload so no part is kept; an abort that fails is left to R2's own cleanup. */
  async abort(): Promise<void> {
    await this.#upload.abort().catch(() => undefined);
  }
}
