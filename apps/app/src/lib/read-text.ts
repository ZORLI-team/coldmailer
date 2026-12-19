/**
 * A file's text, whatever encoding a spreadsheet saved it in (CR-139):
 * UTF-8 (with or without its byte order mark), UTF-16 with its mark (as
 * Excel's "Unicode text" writes), else Windows-1252, the usual encoding of
 * a CSV saved by Excel on Windows. A file that is not valid UTF-8 is never
 * read as UTF-8, which would turn every accented letter into U+FFFD.
 */
const UTF8_MARK = [0xef, 0xbb, 0xbf];
const UTF16_LE_MARK = [0xff, 0xfe];
const UTF16_BE_MARK = [0xfe, 0xff];

function startsWith(bytes: Uint8Array, mark: readonly number[]): boolean {
  return mark.every((byte, at) => bytes[at] === byte);
}

/** Decodes the bytes: the mark's encoding, else UTF-8 when valid, else Windows-1252. */
export function decodeText(bytes: Uint8Array): string {
  if (startsWith(bytes, UTF16_LE_MARK))
    return new TextDecoder("utf-16le").decode(bytes.subarray(UTF16_LE_MARK.length));
  if (startsWith(bytes, UTF16_BE_MARK))
    return new TextDecoder("utf-16be").decode(bytes.subarray(UTF16_BE_MARK.length));
  const body = startsWith(bytes, UTF8_MARK) ? bytes.subarray(UTF8_MARK.length) : bytes;
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(body);
  } catch {
    // Not UTF-8: a spreadsheet's legacy encoding.
    return new TextDecoder("windows-1252").decode(body);
  }
}

export async function readText(file: Blob): Promise<string> {
  return decodeText(new Uint8Array(await file.arrayBuffer()));
}
