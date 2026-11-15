/**
 * `GET /v1/settings/{section}`: the section as the caller's workspace sees it
 * (its override within the instance limits, else the instance's value, else
 * the default). `GET /v1/settings/{section}/instance`: the instance's value,
 * which is also the default and the limits of a workspace section.
 */
import { createRoute } from "@hono/zod-openapi";
import { defineRoute } from "../../registry.ts";
import { errorResponse } from "../platform/error-schema.ts";
import { sectionParamsSchema, settingAnswerSchema } from "./schemas.ts";
import { callerOf, settingsOf } from "./service.ts";

export const SETTINGS_READ = "settings.read";
export const INSTANCE_SETTINGS_READ = "instance_settings.read";

const responses = {
  200: {
    description: "The section's value, version and limits.",
    content: { "application/json": { schema: settingAnswerSchema } },
  },
  400: errorResponse("The section name is not valid."),
  401: errorResponse("Not signed in."),
  403: errorResponse("Missing the permission."),
  404: errorResponse("There is no such section."),
};

export const readSettingRoute = defineRoute({
  permission: SETTINGS_READ,
  route: createRoute({
    method: "get",
    path: "/{section}",
    operationId: "getSetting",
    tags: ["settings"],
    summary: "Read a settings section for this workspace",
    request: { params: sectionParamsSchema },
    responses,
  }),
  handler: async (c) => {
    const caller = await callerOf(c);
    const { section } = c.req.valid("param");
    const setting = await settingsOf(c).forWorkspace(caller.workspaceId).read(section);
    return c.json({ setting }, 200);
  },
});

export const readInstanceSettingRoute = defineRoute({
  permission: INSTANCE_SETTINGS_READ,
  route: createRoute({
    method: "get",
    path: "/{section}/instance",
    operationId: "getInstanceSetting",
    tags: ["settings"],
    summary: "Read a settings section's instance value",
    request: { params: sectionParamsSchema },
    responses,
  }),
  handler: async (c) => {
    await callerOf(c);
    const { section } = c.req.valid("param");
    const setting = await settingsOf(c).forInstance().read(section);
    return c.json({ setting }, 200);
  },
});
