/**
 * `PUT /v1/settings/{section}`: changes the caller's workspace override of a
 * workspace section, within the instance limits (AC-F010-3).
 * `PUT /v1/settings/{section}/instance`: changes the instance's value. Each
 * change names the version it was based on, bumps it, is audited and emits
 * setting.changed (AC-F010-2, AC-F010-4).
 */
import { createRoute } from "@hono/zod-openapi";
import { defineRoute } from "../../registry.ts";
import { errorResponse } from "../platform/error-schema.ts";
import { sectionParamsSchema, settingAnswerSchema, settingBodySchema } from "./schemas.ts";
import { callerOf, changeBy, settingsOf } from "./service.ts";

export const SETTINGS_UPDATE = "settings.update";
export const INSTANCE_SETTINGS_UPDATE = "instance_settings.update";

const request = {
  params: sectionParamsSchema,
  body: { required: true, content: { "application/json": { schema: settingBodySchema } } },
};

const responses = {
  200: {
    description: "The section after the change.",
    content: { "application/json": { schema: settingAnswerSchema } },
  },
  400: errorResponse("The value does not match the section's schema."),
  401: errorResponse("Not signed in."),
  403: errorResponse("Missing the permission."),
  404: errorResponse("There is no such section."),
  409: errorResponse("The setting changed since it was loaded, or it is instance-wide."),
};

export const updateSettingRoute = defineRoute({
  permission: SETTINGS_UPDATE,
  route: createRoute({
    method: "put",
    path: "/{section}",
    operationId: "updateSetting",
    tags: ["settings"],
    summary: "Change a settings section for this workspace",
    request,
    responses: {
      ...responses,
      422: errorResponse("The value goes past a limit set for the instance."),
    },
  }),
  handler: async (c) => {
    const caller = await callerOf(c);
    const { section } = c.req.valid("param");
    const setting = await settingsOf(c)
      .forWorkspace(caller.workspaceId)
      .update(section, c.req.valid("json"), changeBy(c, caller));
    return c.json({ setting }, 200);
  },
});

export const updateInstanceSettingRoute = defineRoute({
  permission: INSTANCE_SETTINGS_UPDATE,
  route: createRoute({
    method: "put",
    path: "/{section}/instance",
    operationId: "updateInstanceSetting",
    tags: ["settings"],
    summary: "Change a settings section's instance value",
    request,
    responses,
  }),
  handler: async (c) => {
    const caller = await callerOf(c);
    const { section } = c.req.valid("param");
    const setting = await settingsOf(c)
      .forInstance()
      .update(section, c.req.valid("json"), changeBy(c, caller));
    return c.json({ setting }, 200);
  },
});
