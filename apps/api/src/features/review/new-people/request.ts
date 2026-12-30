/**
 * Asking for the first emails of people added after their company's
 * research (CR-175): the ones named, or everyone waiting who has a place
 * (`find.ts`), at most NEW_PEOPLE_MAX. Each person is one
 * `angle.requested`, written from the research queue (`handler.ts`), so a
 * request writes nothing itself. Asking again for someone whose email is
 * written changes nothing.
 */
import { AppError } from "@ce/core/errors";
import { createEvent, getEvent } from "@ce/core/events";
import type { Logger } from "@ce/core/logger";
import { WRITE_FIRST_EMAIL } from "@ce/core/tasks";
import { commitAndDispatch } from "../../../events/publish.ts";
import type { EventRuntime } from "../../../events/runtime.ts";
import { isWorkspaceActive } from "../../../platform/provisioning/index.ts";
import { RESEARCH_ERRORS } from "../../../workflows/research/index.ts";
import { personaDefinition } from "../../personas/index.ts";
import type { PersonaViewer } from "../../personas/visible.ts";
import { targetsOf } from "../../contacts/index.ts";
import { agentsDo } from "../../tasks/replies/setting.ts";
import { REVIEW_ERRORS } from "../errors.ts";
import { EMAIL_GROUP_ERRORS } from "../groups/errors.ts";
import { newPeopleOf, type NewPeople } from "./find.ts";

export interface FirstEmailsRequest {
  readonly personaId: string;
  readonly contactIds?: readonly string[] | undefined;
  readonly correlationId: string;
}

/** The persona's new people, for a member who may see the persona. */
export async function newPeopleView(
  runtime: EventRuntime,
  member: PersonaViewer,
  personaId: string,
  only?: readonly string[],
): Promise<NewPeople> {
  const { persona, content } = await personaDefinition(runtime.db, member, personaId);
  return await newPeopleOf(
    runtime.db.forWorkspace(member.workspaceId),
    { id: persona.id, ...targetsOf(content) },
    only,
  );
}

/** Queues the first emails; answers the new people and the contact ids queued. */
export async function requestFirstEmails(
  context: { readonly runtime: EventRuntime; readonly logger: Logger },
  member: PersonaViewer,
  request: FirstEmailsRequest,
): Promise<NewPeople & { readonly requested: readonly string[] }> {
  const { runtime, logger } = context;
  const found = await newPeopleView(runtime, member, request.personaId, request.contactIds);
  if (!(await isWorkspaceActive(runtime.db, member.workspaceId)))
    throw new AppError(RESEARCH_ERRORS.workspaceInactive);
  // Nobody would write them (CR-222).
  if (!(await agentsDo(runtime.db.forWorkspace(member.workspaceId), WRITE_FIRST_EMAIL)))
    throw new AppError(EMAIL_GROUP_ERRORS.noAgents);
  const chosen = found.people.filter((person) => person.blocked === null);
  if (chosen.length === 0) throw new AppError(REVIEW_ERRORS.noNewPeople);
  const events = chosen.map((person) =>
    createEvent(
      getEvent("angle.requested", 1),
      {
        workspaceId: member.workspaceId,
        subject: `contact:${person.contact.id}`,
        actor: member.userId,
        correlationId: request.correlationId,
        payload: {
          contactId: person.contact.id,
          companyId: person.company.id,
          personaId: request.personaId,
          runId: person.runId,
        },
      },
      { newId: runtime.newId, now: runtime.now },
    ),
  );
  await commitAndDispatch(
    runtime,
    runtime.db.forWorkspace(member.workspaceId).unitOfWork(),
    events,
    logger,
  );
  logger.info("first emails requested", { personaId: request.personaId, people: chosen.length });
  return { ...found, requested: chosen.map((person) => person.contact.id) };
}
