/**
 * The event handler registry of the API Worker (docs/ARCHITECTURE.md): each
 * feature adds one line, `.on("<event.type>", handler)`. Handlers are small,
 * idempotent and never call each other; they emit.
 */
import { memberDepartures } from "../../platform/ownership/departures.ts";
import { settingsCacheInvalidator } from "../../platform/settings/handler.ts";
import { createHandlerRegistry } from "../registry.ts";

export const handlers = createHandlerRegistry()
  .on("setting.changed", settingsCacheInvalidator())
  .on("member.role_changed", memberDepartures());
