/** Numbers on the results screens, from the app's one formatter (src/lib/format.ts). */
export { formatCount as countOf, formatShare as shareOf } from "../../../lib/format.ts";

/** The ratio itself, for drawing (0 to 1). */
export function ratioOf(part: number, whole: number): number {
  return whole === 0 ? 0 : part / whole;
}
