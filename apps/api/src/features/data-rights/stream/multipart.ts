/**
 * An R2 multipart upload as a byte sink (T-083): bytes are gathered into one
 * part of EXPORT_PART_BYTES and uploaded when it is full, so the Worker holds
 * at most one part, never the whole object. R2 wants every part but the last
 * the same size, so parts are cut at exactly that size. Past EXPORT_MAX_BYTES
 * the write is refused with `data_rights.export_over_limit`; the caller then
 * aborts the upload, so no partial object is left.
 */
import { EXPORT_MAX_BYTES, EXPORT_PART_BYTES } from "@ce/core/constants";
import { AppError } from "@ce/core/errors";
import { DATA_RIGHTS_ERRORS } from "../errors.ts";
import type { ByteSink } from "./zip-stream.ts";

export interface MultipartLimits {
  /** The size of every part but the last (R2 asks at least 5 MiB). */
  readonly partBytes: number;
  /** The largest object written; one byte more is refused. */
  readonly maxBytes: number;
}

export const EXPORT_LIMITS: MultipartLimits = Object.freeze({
  partBytes: EXPORT_PART_BYTES,
  maxBytes: EXPORT_MAX_BYTES,
});

export class MultipartSink implements ByteSink {
  readonly #upload: R2MultipartUpload;
  readonly #limits: MultipartLimits;
  readonly #parts: R2UploadedPart[] = [];
  #buffer: Uint8Array;
  #filled = 0;
  #total = 0;

  private constructor(upload: R2MultipartUpload, limits: MultipartLimits) {
    this.#upload = upload;
    this.#limits = limits;
    this.#buffer = new Uint8Array(limits.partBytes);
  }

  /** Starts a multipart upload of `key`. */
  static async open(
    bucket: R2Bucket,
    key: string,
    options: R2MultipartOptions,
    limits: MultipartLimits = EXPORT_LIMITS,
  ): Promise<MultipartSink> {
    return new MultipartSink(await bucket.createMultipartUpload(key, options), limits);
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
    this.#buffer = new Uint8Array(this.#limits.partBytes);
    this.#filled = 0;
  }

  async write(bytes: Uint8Array): Promise<void> {
    if (this.#total + bytes.length > this.#limits.maxBytes)
      throw new AppError(DATA_RIGHTS_ERRORS.exportOverLimit);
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
