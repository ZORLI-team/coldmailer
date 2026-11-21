/**
 * A small zip writer for workspace exports (AC-F052-1): each file is
 * compressed with `deflate-raw` (Workers' `CompressionStream`) and the
 * archive follows PKWARE's APPNOTE (local headers, central directory, end
 * record; no ZIP64, so an export stays under 4 GiB and 65,535 files). No
 * dependency is added (D-018).
 */
import { AppError } from "@ce/core/errors";
import { DATA_RIGHTS_ERRORS } from "./errors.ts";

// The zip format's own numbers (APPNOTE 4.3), not policy.
const LOCAL_SIGNATURE = 0x04034b50;
const CENTRAL_SIGNATURE = 0x02014b50;
const END_SIGNATURE = 0x06054b50;
const VERSION = 20;
const UTF8_FLAG = 0x0800;
const DEFLATE = 8;
const LOCAL_HEADER_BYTES = 30;
const CENTRAL_HEADER_BYTES = 46;
const END_BYTES = 22;
const CRC_POLYNOMIAL = 0xedb88320;
const BYTE_VALUES = 256;
const BITS_PER_BYTE = 8;
const BYTE_MASK = 0xff;
// MS-DOS date of 1980-01-01 00:00, the zip epoch: export files carry no time of their own.
const DOS_DATE = 0x21;
const ZIP32_LAST_ENTRY = 0xffff;
const ZIP32_LAST_BYTE = 0xffffffff;

export interface ZipFile {
  readonly name: string;
  readonly data: Uint8Array;
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(BYTE_VALUES);
  for (let index = 0; index < BYTE_VALUES; index += 1) {
    let value = index;
    for (let bit = 0; bit < BITS_PER_BYTE; bit += 1)
      value = value & 1 ? CRC_POLYNOMIAL ^ (value >>> 1) : value >>> 1;
    table[index] = value >>> 0;
  }
  return table;
})();

/**
 * The CRC-32 of the bytes so far and then `data`, given the CRC-32 of the
 * bytes so far (0 to start): a file read in chunks gets the same CRC as read whole.
 */
export function crc32Update(previous: number, data: Uint8Array): number {
  let crc = (previous ^ 0xffffffff) >>> 0;
  for (const byte of data)
    crc = (CRC_TABLE[(crc ^ byte) & BYTE_MASK] ?? 0) ^ (crc >>> BITS_PER_BYTE);
  return (crc ^ 0xffffffff) >>> 0;
}

/** The CRC-32 of `data`, as zip records it. */
export function crc32(data: Uint8Array): number {
  return crc32Update(0, data);
}

async function deflate(data: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([data]).stream().pipeThrough(new CompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

interface Entry {
  readonly name: Uint8Array;
  readonly crc: number;
  readonly size: number;
  readonly compressed: Uint8Array;
  readonly offset: number;
}

function header(entry: Entry, central: boolean): Uint8Array {
  const length = (central ? CENTRAL_HEADER_BYTES : LOCAL_HEADER_BYTES) + entry.name.length;
  const bytes = new Uint8Array(length);
  const view = new DataView(bytes.buffer);
  let at = 0;
  const u16 = (value: number) => {
    view.setUint16(at, value, true);
    at += 2;
  };
  const u32 = (value: number) => {
    view.setUint32(at, value, true);
    at += 4;
  };
  u32(central ? CENTRAL_SIGNATURE : LOCAL_SIGNATURE);
  if (central) u16(VERSION);
  u16(VERSION);
  u16(UTF8_FLAG);
  u16(DEFLATE);
  u16(0);
  u16(DOS_DATE);
  u32(entry.crc);
  u32(entry.compressed.length);
  u32(entry.size);
  u16(entry.name.length);
  u16(0);
  if (central) {
    u16(0);
    u16(0);
    u16(0);
    u32(0);
    u32(entry.offset);
  }
  bytes.set(entry.name, at);
  return bytes;
}

function endRecord(count: number, size: number, offset: number): Uint8Array {
  const bytes = new Uint8Array(END_BYTES);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, END_SIGNATURE, true);
  view.setUint16(8, count, true);
  view.setUint16(10, count, true);
  view.setUint32(12, size, true);
  view.setUint32(16, offset, true);
  return bytes;
}

function tooLarge(): never {
  throw new AppError(DATA_RIGHTS_ERRORS.exportTooLarge);
}

/** The zip archive of `files`, in order; refused beyond what a zip without ZIP64 holds. */
export async function zip(files: readonly ZipFile[]): Promise<Uint8Array> {
  if (files.length > ZIP32_LAST_ENTRY) tooLarge();
  const encoder = new TextEncoder();
  const parts: Uint8Array[] = [];
  const entries: Entry[] = [];
  let offset = 0;
  for (const file of files) {
    const entry: Entry = {
      name: encoder.encode(file.name),
      crc: crc32(file.data),
      size: file.data.length,
      compressed: await deflate(file.data),
      offset,
    };
    const local = header(entry, false);
    parts.push(local, entry.compressed);
    offset += local.length + entry.compressed.length;
    if (offset > ZIP32_LAST_BYTE) tooLarge();
    entries.push(entry);
  }
  const central = entries.map((entry) => header(entry, true));
  const centralSize = central.reduce((total, part) => total + part.length, 0);
  parts.push(...central, endRecord(entries.length, centralSize, offset));
  const out = new Uint8Array(offset + centralSize + END_BYTES);
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}
