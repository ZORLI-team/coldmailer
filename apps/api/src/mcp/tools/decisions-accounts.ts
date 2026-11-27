/**
 * Agent decisions (CR-122) for account memory (CR-124): an agent reads what
 * the workspace has told a company and records commitments, notes and
 * relationships, as a person does on the company page. None sends email.
 */
import { read, write, type AgentDecision } from "./decision-kinds.ts";

const COMPANY = "/companies/{id}";

export const ACCOUNT_DECISIONS: Readonly<Record<string, AgentDecision>> = Object.freeze({
  getAccount: read(),
  addAccountCommitment: write(COMPANY),
  updateAccountCommitment: write(COMPANY),
  removeAccountCommitment: write(COMPANY, { destructive: true }),
  addAccountNote: write(COMPANY),
  updateAccountNote: write(COMPANY),
  removeAccountNote: write(COMPANY, { destructive: true }),
  addAccountRelationship: write(COMPANY),
  removeAccountRelationship: write(COMPANY, { destructive: true }),
});
