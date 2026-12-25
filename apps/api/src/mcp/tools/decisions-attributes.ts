/**
 * Agent decisions (CR-122) for attributes (CR-127): one grouped tool,
 * `manage_attributes`, lists, defines, changes, archives and restores the
 * workspace's attributes, and reads, sets and clears their values on a
 * company, a contact or a member (`me` for the person who connected the
 * agent), by `action` (CR-125's pattern, under MCP_TOOLS_MAX), as a person
 * does in Settings: Attributes and on the company page. `get_company` also
 * answers the values set on the company and its people. None sends email;
 * archiving keeps the values and restoring brings them back, and a cleared
 * value can be set again, so none is destructive.
 */
import { APP_ROUTES } from "@ce/core/app-routes";
import { action, read, write, type AgentDecision } from "./decision-kinds.ts";

const SCREEN = APP_ROUTES.attributes;
const ATTRIBUTES = {
  name: "manage_attributes",
  title:
    "List, define and archive the attributes kept about companies, contacts and members, and read or set their values",
};
const reads = (name: string) => read({ group: action(ATTRIBUTES, name) });
const writes = (name: string) => write(SCREEN, { group: action(ATTRIBUTES, name) });

export const ATTRIBUTE_DECISIONS: Readonly<Record<string, AgentDecision>> = Object.freeze({
  listAttributes: reads("list"),
  createAttribute: writes("create"),
  updateAttribute: writes("update"),
  archiveAttribute: writes("archive"),
  restoreAttribute: writes("restore"),
  getAttributeValues: reads("get_values"),
  setAttributeValue: writes("set_value"),
  clearAttributeValue: writes("clear_value"),
});
