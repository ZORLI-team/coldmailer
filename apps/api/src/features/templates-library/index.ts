/**
 * The shared template library (F-035): persona and sequence templates kept
 * in the organisation's BuildBase Collections (`model.ts`), read with the
 * facade's cached server client (`library.ts`), and copied into a
 * workspace as a new item of the person who starts from one (`start.ts`).
 * The routes are in `./http/`, at `/v1/template-library`.
 */
export { TEMPLATE_LIBRARY_ERRORS } from "./errors.ts";
export { templateLibraryRoutes } from "./http/index.ts";
export {
  templateLibrary,
  type TemplateFilter,
  type TemplateLibrary,
  type TemplateList,
} from "./library.ts";
export {
  parsePersonaTemplate,
  parseSequenceTemplate,
  TEMPLATE_COLLECTIONS,
  TEMPLATE_KINDS,
  type PersonaTemplate,
  type SequenceTemplate,
  type Template,
  type TemplateKind,
} from "./model.ts";
export { startPersona, startSequence } from "./start.ts";
