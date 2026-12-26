/** What ids look like, apart from `@ce/core/ids` so that the app can use it without zod (CR-207). */
import type { IdPrefix } from "../ids/index.ts";

/**
 * The 26 characters after an id's prefix, as the API's document gives them
 * for the ids it takes. Looser than ULID_PATTERN, which also knows that a
 * first character above 7 is a time no clock reaches.
 */
export const ID_BODY_PATTERN = "[0-9A-HJKMNP-TV-Z]{26}";

/** What an id with this prefix looks like, for a schema that takes one: `idPattern("co")`. */
export function idPattern(prefix: IdPrefix): RegExp {
  return new RegExp(`^${prefix}_${ID_BODY_PATTERN}$`);
}
