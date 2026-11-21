/**
 * A streaming zip writer for workspace exports (T-083, AC-F052-1): each
 * file's bytes are read chunk by chunk, compressed with `deflate-raw`
 * (Workers' `CompressionStream`) and handed to a sink as they come, so
 * neither a file nor the archive is ever held whole. Sizes and CRC are not
 * known before a file is written, so each entry sets bit 3 and is followed by
 * a data descriptor (PKWARE APPNOTE 4.3.9); the central directory carries the
 * same values, so any zip reader opens it. No ZIP64: past 4 GiB or 65,535
 * files the archive is refused, as `zip.ts` does. The central directory may
 * list an entry first that was written last (the manifest, whose counts are
 * known only at the end), so readers list files in the same order as before.
 */
import { AppError } from "@ce/core/errors";
import { DATA_RIGHTS_ERRORS } from "../errors.ts";
import { crc32Update } from "../zip.ts";

// The zip format's own numbers (APPNOTE 4.3), not policy.
const LOCAL_SIGNATURE = 0x04034b50;
const DESCRIPTOR_SIGNATURE = 0x08074b50;
const CENTRAL_SIGNATURE = 0x02014b50;
const END_SIGNATURE = 0x06054b50;
const VERSION = 20;
const UTF8_FLAG = 0x0800;
const DESCRIPTOR_FLAG = 0x0008;
const DEFLATE = 8;
const LOCAL_HEADER_BYTES = 30;
const DESCRIPTOR_BYTES = 16;
const CENTRAL_HEADER_BYTES = 46;
const END_BYTES = 22;
// MS-DOS date of 1980-01-01 00:00, the zip epoch: export files carry no time of their own.
const DOS_DATE = 0x21;
const ZIP32_LAST_ENTRY = 0xffff;
const ZIP32_LAST_BYTE = 0xffffffff;

/** Where the archive's bytes go, in order; a write may be refused by throwing. */
export interface ByteSink {
  write(bytes: Uint8Array): Promise<void>;
}

interface Entry {
  readonly name: Uint8Array;
  readonly crc: number;
  readonly size: number;
  readonly compressedSize: number;
  readonly offset: number;
}

class Bytes {
  readonly bytes: Uint8Array;
  readonly #view: DataView;
  #at = 0;
  constructor(length: number) {
    this.bytes = new Uint8Array(length);
    this.#view = new DataView(this.bytes.buffer);
  }
  u16(value: number): this {
    this.#view.setUint16(this.#at, value, true);
    this.#at += 2;
    return this;
  }
  u32(value: number): this {
    this.#view.setUint32(this.#at, value, true);
    this.#at += 4;
    return this;
  }
  set(data: Uint8Array): this {
    this.bytes.set(data, this.#at);
    this.#at += data.length;
    return this;
  }
}

function tooLarge(): never {
  throw new AppError(DATA_RIGHTS_ERRORS.exportTooLarge);
}

function localHeader(name: Uint8Array): Uint8Array {
  return new Bytes(LOCAL_HEADER_BYTES + name.length)
    .u32(LOCAL_SIGNATURE)
    .u16(VERSION)
    .u16(UTF8_FLAG | DESCRIPTOR_FLAG)
    .u16(DEFLATE)
    .u16(0)
    .u16(DOS_DATE)
    .u32(0)
    .u32(0)
    .u32(0)
    .u16(name.length)
    .u16(0)
    .set(name).bytes;
}

function descriptor(entry: Entry): Uint8Array {
  return new Bytes(DESCRIPTOR_BYTES)
    .u32(DESCRIPTOR_SIGNATURE)
    .u32(entry.crc)
    .u32(entry.compressedSize)
    .u32(entry.size).bytes;
}

function centralHeader(entry: Entry): Uint8Array {
  return new Bytes(CENTRAL_HEADER_BYTES + entry.name.length)
    .u32(CENTRAL_SIGNATURE)
    .u16(VERSION)
    .u16(VERSION)
    .u16(UTF8_FLAG | DESCRIPTOR_FLAG)
    .u16(DEFLATE)
    .u16(0)
    .u16(DOS_DATE)
    .u32(entry.crc)
    .u32(entry.compressedSize)
    .u32(entry.size)
    .u16(entry.name.length)
    .u16(0)
    .u16(0)
    .u16(0)
    .u16(0)
    .u32(0)
    .u32(entry.offset)
    .set(entry.name).bytes;
}

function endRecord(count: number, size: number, offset: number): Uint8Array {
  return new Bytes(END_BYTES)
    .u32(END_SIGNATURE)
    .u16(0)
    .u16(0)
    .u16(count)
    .u16(count)
    .u32(size)
    .u32(offset)
    .u16(0).bytes;
}

/** Writes a zip archive to a sink one file, and one chunk, at a time. */
export class StreamingZip {
  readonly #sink: ByteSink;
  readonly #entries: Entry[] = [];
  readonly #encoder = new TextEncoder();
  #offset = 0;

  constructor(sink: ByteSink) {
    this.#sink = sink;
  }

  async #write(bytes: Uint8Array): Promise<void> {
    this.#offset += bytes.length;
    if (this.#offset > ZIP32_LAST_BYTE) tooLarge();
    await this.#sink.write(bytes);
  }

  /**
   * Adds the file `name` whose bytes are `chunks`, compressing them as they
   * are read. With `listFirst`, the central directory lists it before the
   * files added earlier.
   */
  async add(
    name: string,
    chunks: AsyncIterable<Uint8Array> | Iterable<Uint8Array>,
    options: { listFirst?: boolean } = {},
  ): Promise<void> {
    if (this.#entries.length >= ZIP32_LAST_ENTRY) tooLarge();
    const encodedName = this.#encoder.encode(name);
    const offset = this.#offset;
    await this.#write(localHeader(encodedName));
    const compression = new CompressionStream("deflate-raw");
    const writer = compression.writable.getWriter();
    let compressedSize = 0;
    const drain = (async () => {
      const reader = compression.readable.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) return;
        compressedSize += value.length;
        await this.#write(value);
      }
    })();
    // A sink that refuses a write stops the drain; racing it keeps a write
    // waiting on a full compression stream from waiting for ever.
    drain.catch(() => undefined);
    let crc = 0;
    let size = 0;
    try {
      for await (const chunk of chunks) {
        crc = crc32Update(crc, chunk);
        size += chunk.length;
        if (size > ZIP32_LAST_BYTE) tooLarge();
        const written = writer.write(chunk);
        written.catch(() => undefined);
        await Promise.race([written, drain]);
      }
      await Promise.all([writer.close(), drain]);
    } catch (error) {
      await writer.abort(error).catch(() => undefined);
      throw error;
    }
    const entry: Entry = { name: encodedName, crc, size, compressedSize, offset };
    await this.#write(descriptor(entry));
    if (options.listFirst === true) this.#entries.unshift(entry);
    else this.#entries.push(entry);
  }

  /** Writes the central directory and end record; answers the archive's size in bytes. */
  async finish(): Promise<number> {
    const start = this.#offset;
    for (const entry of this.#entries) await this.#write(centralHeader(entry));
    const centralSize = this.#offset - start;
    await this.#write(endRecord(this.#entries.length, centralSize, start));
    return this.#offset;
  }
}
