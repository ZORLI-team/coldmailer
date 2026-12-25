/**
 * Phrases that tell a reader an email was made for a list (CR-189). People
 * who get many cold emails stop reading at the first of them. They are in
 * English; a workspace adds its own, in any language, to its voice settings.
 */
export const STOCK_PHRASES: readonly string[] = Object.freeze([
  "hope this email finds you well",
  "hope this finds you well",
  "hope you are doing well",
  "hope you're doing well",
  "i came across",
  "i stumbled upon",
  "i was impressed by",
  "i love what you",
  "reaching out",
  "touch base",
  "circle back",
  "quick question",
  "just checking in",
  "pick your brain",
  "game changer",
  "game-changer",
  "cutting-edge",
  "state-of-the-art",
  "best-in-class",
  "world-class",
  "seamless",
  "seamlessly",
  "leverage",
  "supercharge",
  "revolutionize",
  "revolutionise",
  "synergy",
  "synergies",
  "in today's fast-paced",
  "to the next level",
  "delve",
  "one-stop shop",
  "win-win",
  "no-brainer",
  "low-hanging fruit",
]);

/** What a follow-up says when it has nothing new to say (CR-197). */
export const EMPTY_FOLLOW_UP_PHRASES: readonly string[] = Object.freeze([
  "just following up",
  "wanted to follow up",
  "following up on my",
  "bumping this",
  "checking in",
  "in case you missed",
  "in case it slipped",
  "did you see my",
  "top of your inbox",
  "have not heard back",
  "haven't heard back",
]);

const plain = (text: string) =>
  text
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();

const LETTER = /[\p{L}\p{N}]/u;

/** Whether `phrase` is in `text` as whole words, whatever its case, spaces and quotation marks. */
export function saysPhrase(text: string, phrase: string): boolean {
  const [inside, words] = [plain(text), plain(phrase)];
  if (words === "") return false;
  const cut = (at: number) => at >= 0 && at < inside.length && LETTER.test(inside.charAt(at));
  for (let at = inside.indexOf(words); at !== -1; at = inside.indexOf(words, at + 1)) {
    const end = at + words.length;
    const inWord =
      (LETTER.test(words.charAt(0)) && cut(at - 1)) ||
      (LETTER.test(words.charAt(words.length - 1)) && cut(end));
    if (!inWord) return true;
  }
  return false;
}

/** The first `count` words, without case and signs: how an email opens. */
export const openingOf = (text: string, count: number): string =>
  plain(text)
    .split(" ")
    .map((word) => word.replace(/[^\p{L}\p{N}']/gu, ""))
    .filter((word) => word !== "")
    .slice(0, count)
    .join(" ");
