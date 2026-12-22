/** A sentence whose `{link}` is a link to a scheduling tool's own page, opened in a new tab. */
import { TextLink } from "@ce/ui";
import { bkw, type BookingWord } from "./messages.ts";

const MARK = "\u0000";

export function WithLink({ text, link, to }: { text: BookingWord; link: BookingWord; to: string }) {
  const [before = "", after = ""] = bkw(text, { link: MARK }).split(MARK);
  return (
    <>
      {before}
      <TextLink href={to} target="_blank" rel="noreferrer">
        {bkw(link)}
      </TextLink>
      {after}
    </>
  );
}
