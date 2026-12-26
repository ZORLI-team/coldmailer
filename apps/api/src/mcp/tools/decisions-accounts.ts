/**
 * Agent decisions (CR-122) for account memory (CR-124): `get_company` also
 * answers the company's account (and, asked for, its timeline, CR-131),
 * and one grouped tool, `manage_account_memory`, records, corrects and
 * removes commitments, notes and relationships, removes an introduction
 * by name only (CR-130), and lists, keeps and dismisses suggested
 * commitments and re-reads old memory with today's rules (CR-131), by
 * `action` (CR-125's pattern, under MCP_TOOLS_MAX), as a person does on
 * the company page and in Settings → Attributes. None sends email. An
 * agent may keep a suggestion as it may add a commitment (`threads.label`);
 * re-reading needs `settings.update`, which the route checks.
 */
import { APP_ROUTES } from "@ce/core/app-routes";
import { screenOf } from "./links.ts";
import { action, read, tool, write, type AgentDecision } from "./decision-kinds.ts";

const COMPANY = screenOf(APP_ROUTES.company);
const SETTINGS = APP_ROUTES.attributes;
const MEMORY = {
  name: "manage_account_memory",
  title:
    "Record, correct or remove what was told to a company, a note or who is who there; keep or dismiss suggested commitments",
};
const as = (name: string, destructive = false) =>
  write(COMPANY, { group: action(MEMORY, name), ...(destructive ? { destructive } : {}) });

export const ACCOUNT_DECISIONS: Readonly<Record<string, AgentDecision>> = Object.freeze({
  getAccount: tool("read", "get_company"),
  getCompanyTimeline: tool("read", "get_company"),
  addAccountCommitment: as("add_commitment"),
  updateAccountCommitment: as("update_commitment"),
  removeAccountCommitment: as("remove_commitment", true),
  addAccountNote: as("add_note"),
  updateAccountNote: as("update_note"),
  removeAccountNote: as("remove_note", true),
  addAccountRelationship: as("add_relationship"),
  removeAccountRelationship: as("remove_relationship", true),
  removeAccountIntroduction: as("remove_introduction", true),
  listAccountSuggestions: read({ group: action(MEMORY, "list_suggestions") }),
  confirmAccountSuggestion: as("confirm_suggestion"),
  dismissAccountSuggestion: as("dismiss_suggestion"),
  rereadAccountMemory: write(SETTINGS, { group: action(MEMORY, "reread_old_memory") }),
});
