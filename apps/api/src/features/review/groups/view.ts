/** How a group of first emails is answered (CR-185): where it stands, its sample and what is left to do. */
import { EMAIL_GROUPS_SHOWN } from "@ce/core/constants";
import { WRITE_FIRST_EMAIL } from "@ce/core/tasks";
import { campaigns, countAll, desc, emailGroupItems, emailGroups, inJsonList } from "@ce/db";
import type { ScopedRepository } from "@ce/db";
import type { PersonaViewer } from "../../personas/visible.ts";
import { agentsDo } from "../../tasks/replies/setting.ts";
import { visiblePersonaIds } from "../queue.ts";
import type { DecisionContext } from "../reject.ts";
import { companiesById, contactsById } from "../store.ts";
import { possibleGroups } from "./start.ts";
import { emailsOf, readingOf, type GroupEmail } from "./state.ts";
import type { GroupRow } from "./store.ts";
import { unsent } from "./undo.ts";
import { approvalsIn } from "./work.ts";

async function campaignNames(workspace: ScopedRepository, ids: readonly string[]) {
  const rows = await workspace.select(campaigns, { where: inJsonList(campaigns.id, ids) });
  return new Map(rows.map(({ id, name }) => [id, name]));
}

const summaryOf = (group: GroupRow, campaignName: string | undefined, emails: number) => ({
  id: group.id,
  status: group.status,
  campaignId: group.campaignId,
  campaignName: campaignName ?? group.campaignId,
  writtenWith: group.writtenWith,
  emails,
  startedAt: group.createdAt,
});

/** The groups that can be started, and the newest ones there are. */
export async function groupsView({ runtime }: DecisionContext, member: PersonaViewer) {
  const { db } = runtime;
  const workspace = db.forWorkspace(member.workspaceId);
  const [possible, newest] = await Promise.all([
    possibleGroups(db, member, runtime.now()),
    workspace.select(emailGroups, {
      orderBy: [desc(emailGroups.createdAt), desc(emailGroups.id)],
      limit: EMAIL_GROUPS_SHOWN,
    }),
  ]);
  const visible = await visiblePersonaIds(
    db,
    member,
    newest.map(({ personaId }) => personaId),
  );
  const rows = newest.filter(({ personaId }) => visible.has(personaId));
  const ids = rows.map(({ id }) => id);
  const [names, sizes] = await Promise.all([
    campaignNames(
      workspace,
      rows.map(({ campaignId }) => campaignId),
    ),
    workspace.aggregate(
      emailGroupItems,
      { groupId: emailGroupItems.groupId, emails: countAll },
      { where: inJsonList(emailGroupItems.groupId, ids), groupBy: [emailGroupItems.groupId] },
    ),
  ]);
  const size = new Map(sizes.map(({ groupId, emails }) => [groupId, emails]));
  return {
    possible: possible.map(({ campaign, writtenWith, emails }) => ({
      campaignId: campaign.id,
      campaignName: campaign.name,
      writtenWith,
      emails,
    })),
    groups: rows.map((row) => summaryOf(row, names.get(row.campaignId), size.get(row.id) ?? 0)),
  };
}

export async function groupView(
  { runtime }: DecisionContext,
  member: PersonaViewer,
  group: GroupRow,
) {
  const workspace = runtime.db.forWorkspace(member.workspaceId);
  const emails = await emailsOf(workspace, group);
  const { toRead, rest, edited } = readingOf(emails);
  const shown = emails.filter(({ inSample, state }) => inSample || state === "left");
  const [people, names, byAgents, open] = await Promise.all([
    contactsById(
      workspace,
      shown.map(({ item }) => item.contactId),
    ),
    campaignNames(workspace, [group.campaignId]),
    agentsDo(workspace, WRITE_FIRST_EMAIL),
    unsent(workspace, approvalsIn(emails)),
  ]);
  const companies = await companiesById(
    workspace,
    people.map(({ companyId }) => companyId),
  );
  const person = new Map(people.map((row) => [row.id, row]));
  const company = new Map(companies.map((row) => [row.id, row.name ?? row.domain]));
  const line = ({ item, state, why }: GroupEmail) => {
    const found = person.get(item.contactId);
    return {
      contactId: item.contactId,
      runId: item.runId,
      contactName: found?.name ?? null,
      companyName: company.get(found?.companyId ?? "") ?? "",
      state,
      why,
    };
  };
  const count = (state: GroupEmail["state"]) =>
    emails.filter((email) => email.state === state).length;
  const waiting = toRead.length + rest.length;
  return {
    ...summaryOf(group, names.get(group.campaignId), emails.length),
    stopReason: group.stopReason,
    note: group.note,
    startedBy: group.startedBy,
    decidedBy: group.decidedBy,
    decidedAt: group.decidedAt,
    counts: {
      toRead: toRead.length,
      read: count("approved"),
      edited: edited.length,
      rest: rest.length,
      approvedTogether: count("approved_together"),
      left: count("left"),
      unsent: open.length,
    },
    mayApproveRest: group.status === "reading" && toRead.length === 0 && rest.length > 0,
    maySendBack: group.status === "stopped" && byAgents && waiting > 0,
    mayUndo: (group.status === "approved" || group.status === "stopped") && open.length > 0,
    sample: shown.filter(({ inSample }) => inSample).map(line),
    left: shown.filter(({ inSample }) => !inSample).map(line),
  };
}
