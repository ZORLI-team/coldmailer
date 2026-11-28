/**
 * Agent decisions (CR-122) for account memory (CR-124): `get_company` also
 * answers the company's account, and one grouped tool,
 * `manage_account_memory`, records, corrects and removes commitments, notes
 * and relationships, and removes an introduction by name only (CR-130), by `action` (CR-125's pattern, under MCP_TOOLS_MAX), as
 * a person does on the company page. None sends email.
 */
import { action, tool, write, type AgentDecision } from "./decision-kinds.ts";

const COMPANY = "/companies/{id}";
const MEMORY = {
  name: "manage_account_memory",
  title: "Record, correct or remove what was told to a company, a note or who is who there",
};
const as = (name: string, destructive = false) =>
  write(COMPANY, { group: action(MEMORY, name), ...(destructive ? { destructive } : {}) });

export const ACCOUNT_DECISIONS: Readonly<Record<string, AgentDecision>> = Object.freeze({
  getAccount: tool("read", "get_company"),
  addAccountCommitment: as("add_commitment"),
  updateAccountCommitment: as("update_commitment"),
  removeAccountCommitment: as("remove_commitment", true),
  addAccountNote: as("add_note"),
  updateAccountNote: as("update_note"),
  removeAccountNote: as("remove_note", true),
  addAccountRelationship: as("add_relationship"),
  removeAccountRelationship: as("remove_relationship", true),
  removeAccountIntroduction: as("remove_introduction", true),
});
