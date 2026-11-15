/**
 * The event handler registry of the API Worker (docs/ARCHITECTURE.md): each
 * feature adds one line, `.on("<event.type>", handler)`. Handlers are small,
 * idempotent and never call each other; they emit.
 */
import { createHandlerRegistry } from "../registry.ts";

export const handlers = createHandlerRegistry();
