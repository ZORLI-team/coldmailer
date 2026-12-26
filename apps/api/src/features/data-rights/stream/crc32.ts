/** The CRC-32 a zip archive records for each file (PKWARE APPNOTE 4.4.7). */
const CRC_POLYNOMIAL = 0xedb88320;
const BYTE_VALUES = 256;
const BITS_PER_BYTE = 8;
const BYTE_MASK = 0xff;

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
