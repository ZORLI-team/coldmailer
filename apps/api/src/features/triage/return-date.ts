/**
 * The day an absence notice says its sender is back, read by rules
 * (CR-186). Only a date that stands right after words of returning, or of
 * being away until then, and that nobody can read two ways: a month by its
 * name, `2027-01-04`, or `4.1.2027` with dots, which is always day first.
 * `1/4/2027` is left alone. Anything unsure answers null, and the pause
 * lasts OUT_OF_OFFICE_PAUSE_DAYS.
 */
import { RETURN_DATE_MAX_DAYS } from "@ce/core/constants";
import { MS_PER_DAY } from "@ce/core/time";

/** The start of each month's name in English, German, French, Spanish, Italian, Dutch and Portuguese. */
const MONTHS: readonly RegExp[] = [
  /^(?:jan|gen|ene)/,
  /^(?:feb|fév|fev)/,
  /^(?:mar(?!di|tes)|mär|maa|mrt)/,
  /^(?:apr|avr|abr)/,
  /^(?:may|mai|mei|mag)/,
  /^(?:jun|juin|giu)/,
  /^(?:jul|juil|lug)/,
  /^(?:aug|aoû|aou|ago)/,
  /^(?:sep|set)/,
  /^(?:oct|okt|ott|out)/,
  /^(?:nov)/,
  /^(?:dec|dez|déc|dic)/,
];

const WEEKDAY =
  "(?:(?:on |am |den |dem |le |el |il |op |em |the )*(?:(?:mon|tues|wednes|thurs|fri|satur|sun)day|(?:mon|diens|donners|frei|sams|sonn)tag|mittwoch|lundi|mardi|mercredi|jeudi|vendredi|lunes|martes|mi[ée]rcoles|jueves|viernes|luned[ìi]|marted[ìi]|mercoled[ìi]|gioved[ìi]|venerd[ìi])[ ,]+)?";
const BEFORE =
  "(?:back|return(?:ing)?|until|till|through|zur[üu]ck|wieder|bis(?: zum| einschlie(?:ß|ss)lich)?|ab|retour|jusqu'au|jusqu'à|hasta|vuelvo|regreso|fino al|rientro|tot(?: en met)?|terug|at[ée]|regresso)";
const LINK =
  "(?:[ :]+(?:in the office|to the office|to work|im b[üu]ro|erreichbar|au bureau|en la oficina|in ufficio|op kantoor))?[ :,]+";
const SMALL = "(?:(?:on|the|am|dem|den|le|el|il|op|em|al|o|dia)[ ]+)*";
const DATE =
  "(\\d{4}-\\d{2}-\\d{2}|\\d{1,2}\\.\\s?\\d{1,2}\\.(?:\\s?\\d{4})?|\\d{1,2}(?:st|nd|rd|th|er|\\.|º)?(?: of| de)? \\p{L}{3,10}\\.?(?:,? (?:de )?\\d{4})?|\\p{L}{3,10}\\.? \\d{1,2}(?:st|nd|rd|th)?(?:,? \\d{4})?)(?![\\p{L}\\d/])";
const AT = new RegExp(`(?<!\\p{L})${BEFORE}${LINK}${SMALL}${WEEKDAY}${SMALL}${DATE}`, "giu");

interface Day {
  readonly year: number | null;
  readonly month: number;
  readonly day: number;
}

function dayIn(words: string): Day | null {
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(words);
  if (iso !== null) return { year: Number(iso[1]), month: Number(iso[2]), day: Number(iso[3]) };
  const dotted = /^(\d{1,2})\.\s?(\d{1,2})\.\s?(\d{4})?$/.exec(words);
  if (dotted !== null)
    return {
      year: dotted[3] === undefined ? null : Number(dotted[3]),
      month: Number(dotted[2]),
      day: Number(dotted[1]),
    };
  const name = (/\p{L}{3,}/gu.exec(words)?.[0] ?? "").toLowerCase();
  const month = MONTHS.findIndex((start) => start.test(name)) + 1;
  const day = /(?<!\d)\d{1,2}(?!\d)/.exec(words)?.[0];
  if (month === 0 || day === undefined) return null;
  const year = /\d{4}/.exec(words)?.[0];
  return { year: year === undefined ? null : Number(year), month, day: Number(day) };
}

/** The date as `YYYY-MM-DD`; null for a day that does not exist. */
function written(year: number, { month, day }: Day): string | null {
  const time = new Date(Date.UTC(year, month - 1, day));
  return time.getUTCMonth() === month - 1 && time.getUTCDate() === day
    ? time.toISOString().slice(0, 10)
    : null;
}

/** The latest day of return the notice names, on or after the day it arrived; null when unsure. */
export function returnDateIn(text: string, arrivedOn: string): string | null {
  const arrived = Date.parse(`${arrivedOn}T00:00:00Z`);
  const near = (date: string | null): date is string => {
    if (date === null) return false;
    const days = (Date.parse(`${date}T00:00:00Z`) - arrived) / MS_PER_DAY;
    return days >= 0 && days <= RETURN_DATE_MAX_DAYS;
  };
  const thisYear = Number(arrivedOn.slice(0, 4));
  const plain = text.replace(/[’‘`]/g, "'").replace(/\s+/g, " ");
  const found = [...plain.matchAll(AT)].flatMap(([, words = ""]) => {
    const day = dayIn(words);
    if (day === null) return [];
    const years = day.year === null ? [thisYear, thisYear + 1] : [day.year];
    return years.map((year) => written(year, day)).filter(near);
  });
  return found.sort().at(-1) ?? null;
}
