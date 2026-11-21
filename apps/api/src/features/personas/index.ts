/**
 * Personas (F-034): who the workspace writes to, each part with its why
 * note (`model.ts`), versioned so a saved version never changes
 * (`versions.ts`), personal or shared (`visible.ts`, on the ownership
 * table). The routes are in `./http/`. For the features that follow: the
 * persona builder agent (T-045) saves its drafts with `savePersonaVersion`,
 * research (T-048) and fit scoring (T-049) read a version with
 * `personaDefinition`, and campaigns (T-053) name a persona's version.
 */
export { PERSONA_ERRORS } from "./errors.ts";
export { personaRoutes, PERSONAS_UPDATE } from "./http/index.ts";
export {
  LIST_PARTS,
  PERSONA_RESOURCE,
  SENIORITY_LEVELS,
  type PersonaContent,
  type SeniorityLevel,
} from "./model.ts";
export {
  createPersona,
  personaDefinition,
  savePersonaVersion,
  type PersonaDefinition,
} from "./versions.ts";
export { visiblePersonas, visibleScope, type PersonaViewer } from "./visible.ts";
