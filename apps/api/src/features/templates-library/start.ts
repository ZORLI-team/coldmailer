/**
 * Starting from a template (AC-F035-2): the template is copied into the
 * workspace as a new item of the person who started it, through the
 * features' own writers, so it is checked and stored exactly as one they
 * made by hand. A persona copy is personal (only its owner sees it until
 * they share it, AC-F034-4) at version 1. A sequence copy is a new sequence
 * at version 1 created by that person; sequences have no personal scope
 * (F-032), so the workspace sees it as it sees every sequence. The copy
 * keeps nothing linked to the template: later changes in BuildBase never
 * reach it, and editing it never reaches the library.
 */
import type { Id } from "@ce/core/ids";
import type { EventRuntime } from "../../events/runtime.ts";
import { createPersona, type PersonaDefinition, type PersonaViewer } from "../personas/index.ts";
import type { PersonaWriter } from "../personas/versions.ts";
import { createSequence } from "../sequences/index.ts";
import type { TemplateLibrary } from "./library.ts";

export interface StartPersonaInput {
  readonly templateId: string;
  /** The copy's name; the template's by default. */
  readonly name: string | null;
  /** An offer of the workspace for the copy, or none. */
  readonly offerId: string | null;
}

export interface StartSequenceInput {
  readonly templateId: string;
  readonly name: string | null;
}

export async function startPersona(
  library: TemplateLibrary,
  writer: PersonaWriter,
  member: PersonaViewer,
  input: StartPersonaInput,
): Promise<PersonaDefinition> {
  const template = await library.persona(input.templateId);
  return await createPersona(writer, member, {
    content: { ...template.persona, name: input.name ?? template.name, offerId: input.offerId },
    scope: "personal",
  });
}

export async function startSequence(
  library: TemplateLibrary,
  runtime: EventRuntime,
  member: { readonly workspaceId: Id<"ws">; readonly userId: string },
  input: StartSequenceInput,
) {
  const template = await library.sequence(input.templateId);
  return await createSequence(
    runtime,
    member.workspaceId,
    { name: input.name ?? template.name, steps: template.steps },
    member.userId,
  );
}
