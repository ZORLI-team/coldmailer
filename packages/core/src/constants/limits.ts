/**
 * The Platform section's input limits (CR-139), apart from `table.ts` only
 * because that file is at FILE_MAX_LINES; `table.ts` spreads them in place,
 * in the documented order.
 */
import { policy } from "./define.ts";

export const INPUT_LIMITS = Object.freeze({
  NAME_MAX_CHARACTERS: policy(200, "characters", "fixed"),
  SAVED_VIEW_NAME_MAX_CHARACTERS: policy(80, "characters", "fixed"),
  PERSONA_PROPOSAL_KEY_MAX_CHARACTERS: policy(300, "characters", "fixed"),
  EMAIL_ADDRESS_MAX_CHARACTERS: policy(254, "characters", "fixed"),
  MEMBER_ID_MAX_CHARACTERS: policy(200, "characters", "fixed"),
  PRODUCT_PAGE_URL_MAX_CHARACTERS: policy(2000, "characters", "fixed"),
  SECRET_SHOWN_TAIL_CHARACTERS: policy(4, "characters", "fixed"),
  API_KEY_SHOWN_CHARACTERS: policy(8, "characters", "fixed"),
  COMMITMENT_KEY_CHARACTERS: policy(80, "characters", "fixed"),
  SEND_IDEMPOTENCY_KEY_MAX_CHARACTERS: policy(200, "characters", "fixed"),
  LIST_PAGE_SIZE: policy(50, "rows", "fixed"),
  LIST_PAGE_SIZE_MAX: policy(100, "rows", "fixed"),
  LIST_CURSOR_MAX_CHARACTERS: policy(2000, "characters", "fixed"),
  LIST_FILTER_VALUES_MAX: policy(50, "values", "fixed"),
});
