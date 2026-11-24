/** "Pause all sending" (CR-123, FLOW-3): the workspace's `sending_pause` setting in the fake API. */
import { API, json, readyRoutes } from "./fake-api.ts";

export const PAUSE_SETTING = `GET ${API}/v1/settings/sending_pause`;
export const SAVE_PAUSE = `PUT ${API}/v1/settings/sending_pause`;

function pauseSetting(paused: boolean, version: number) {
  return {
    setting: {
      section: "sending_pause",
      scope: "workspace",
      layer: "workspace",
      value: { paused },
      source: version === 0 ? "default" : "workspace",
      version,
      updatedAt: null,
      updatedBy: null,
      limits: [],
    },
  };
}

/** The workspace's safety stop, off until it is saved; saving turns it on and back off. */
export function pauseRoutes() {
  let current = pauseSetting(false, 0);
  return {
    ...readyRoutes(),
    [PAUSE_SETTING]: () => json(200, current),
    [SAVE_PAUSE]: () => {
      current = pauseSetting(!current.setting.value.paused, current.setting.version + 1);
      return json(200, current);
    },
  };
}
