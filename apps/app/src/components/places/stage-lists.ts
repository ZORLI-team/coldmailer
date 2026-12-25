/**
 * The stages in the order people and companies go through them (CR-204), as
 * the API names them. The router reads them with an address before a screen
 * is loaded, so only types are imported here.
 */
import type { Schemas } from "@ce/client";

export type PersonStage = Schemas.PersonPlace["stage"];
export type CompanyStage = Schemas.CompanySummary["place"]["stage"];

export const PERSON_STAGES: readonly PersonStage[] = [
  "not_started",
  "researching",
  "writing",
  "in_review",
  "queued",
  "in_sequence",
  "paused",
  "replied",
  "finished",
  "stopped",
  "left_out",
];

export const COMPANY_STAGES: readonly CompanyStage[] = [
  "not_started",
  "researching",
  "needs_look",
  "fits",
  "not_a_fit",
  "failed",
  "do_not_contact",
];
