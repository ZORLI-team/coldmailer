/**
 * Subjects and Message-IDs as the thread matcher compares them
 * (docs/REFERENCE.md, thread matching order).
 *
 * - The subject key drops reply and forward prefixes in the common languages
 *   ("Re:", "RE:", "Fwd:", "AW:", "WG:", "SV:", "TR:", "Rif:", "回复:", with
 *   counters such as "Re[2]:") and leading tags such as "[External]", then
 *   folds spacing and case, so "AW: Re: Supplier payments" and "supplier
 *   payments" have the same key.
 * - Message-IDs keep their angle brackets and case (RFC 5322 compares them
 *   exactly); In-Reply-To and References are read as the list of `<...>`
 *   tokens they hold, ignoring comments some clients add.
 */
import { messageIdSchema } from "@ce/adapters";

const PREFIX =
  /^(?:re|fw|fwd|aw|wg|sv|vs|antw|antwort|tr|rif|ref|réf|res|enc|odp|vá|r|回复|回覆|答复|转发|轉寄)\s*(?:\[\d+\]|\(\d+\))?\s*[:：]\s*/iu;
const LEADING_TAG = /^\[[^\]]{1,40}\]\s*/u;

/** The subject without reply and forward prefixes or leading tags, folded to lower case. */
export function subjectKeyOf(subject: string): string {
  let rest = subject.replace(/\s+/gu, " ").trim();
  for (;;) {
    const next = rest.replace(PREFIX, "").replace(LEADING_TAG, "").trim();
    if (next === rest) break;
    rest = next;
  }
  return rest.toLowerCase();
}

const ANGLE_ID = /<[^<>\s]+>/gu;

function valid(id: string): string | null {
  return messageIdSchema.safeParse(id).success ? id : null;
}

/** The Message-IDs a header names, in order; ids that are not `<local@domain>` are dropped. */
export function messageIdsIn(value: string | undefined | null): string[] {
  if (value === undefined || value === null) return [];
  const ids = (value.match(ANGLE_ID) ?? []).map(valid);
  if (ids.length === 0) {
    // A bare id without brackets, as a few clients write it.
    const bare = value.trim();
    return bare === "" || /\s/u.test(bare) ? [] : [valid(`<${bare}>`)].filter((id) => id !== null);
  }
  return ids.filter((id) => id !== null);
}

/** The one Message-ID a header names (Message-ID, In-Reply-To), or null. */
export function firstMessageId(value: string | undefined | null): string | null {
  return messageIdsIn(value)[0] ?? null;
}
