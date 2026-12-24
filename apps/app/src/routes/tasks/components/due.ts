/** A due day as a date field writes it, `2026-12-31`, and as the time it ends for the reader (CR-185). */
const two = (value: number): string => String(value).padStart(2, "0");

export function dayOf(at: number | null): string {
  if (at === null) return "";
  const date = new Date(at);
  return `${String(date.getFullYear())}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}

/** The end of that day; null for no day. */
export function endOfDay(day: string): number | null {
  const at = new Date(`${day}T23:59:59`).getTime();
  return Number.isNaN(at) ? null : at;
}
