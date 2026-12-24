// @ts-check
/**
 * The stand-in's answers about the deployment rather than the round trip:
 * the sender mailbox and its health, the instance's test mode setting, and
 * which models triage and drafting use. The scenario decides each.
 */
import {
  DAILY_CAP_WARMED,
  RAMP_START_PER_DAY,
  RAMP_STEP_PER_DAY,
  BOUNCE_PAUSE_MIN,
  BOUNCE_PAUSE_RATE,
} from "@ce/core/constants";
import { failure } from "./staging-state.mjs";

/**
 * @param {object} world
 * @param {import("@ce/testing").FakeClock} world.clock
 * @param {import("./staging-state.mjs").StagingState} world.state
 * @param {import("./staging-mail.mjs").Scenario} world.scenario
 */
export function stagingReads({ clock, state, scenario }) {
  const { mailbox } = state;
  const status = scenario.mailbox === "missing" ? null : scenario.mailbox;
  const profile = /** @type {const} */ ({
    level: "instance",
    scopeId: null,
    task: null,
    provider: "workers-ai",
    model: "@cf/meta/llama-3.1-8b-instruct",
    capabilities: ["chat", "structured"],
    keySource: "platform",
    temperature: null,
    maxTokens: null,
    pricing: null,
  });

  /**
   * @param {string} operationId
   * @param {{ params: Record<string, string>, body: any }} input
   * @returns {Promise<import("./staging-double.mjs").Answer>}
   */
  return async (operationId, { params, body }) => {
    switch (operationId) {
      case "listMailboxes": {
        const items =
          status === null
            ? []
            : [
                {
                  id: mailbox.id,
                  address: mailbox.address,
                  displayName: null,
                  provider: "google",
                  providerAppId: null,
                  visibility: "shared",
                  mine: true,
                  status,
                  connectedAt: mailbox.connectedAt,
                },
              ];
        return { status: 200, body: { items } };
      }
      case "getMailboxHealth": {
        const sent = [...state.enrolments.values()].reduce(
          (total, item) => total + item.stepsSent,
          0,
        );
        const items =
          status === null
            ? []
            : [
                {
                  id: mailbox.id,
                  address: mailbox.address,
                  displayName: null,
                  provider: "google",
                  visibility: "shared",
                  mine: true,
                  access: "full",
                  status,
                  sending: {
                    paused: false,
                    pauseReason: null,
                    pausedAt: null,
                    slotsToday: sent,
                    dailyCap: RAMP_START_PER_DAY,
                    warmedCap: DAILY_CAP_WARMED,
                    rampStepPerDay: RAMP_STEP_PER_DAY,
                    warming: true,
                    bounces: { sent, bounced: 0, rate: 0 },
                    refused: 0,
                    complaints: 0,
                    pauseRate: BOUNCE_PAUSE_RATE,
                    pauseMin: BOUNCE_PAUSE_MIN,
                    ownLimits: { pauseRate: null, pauseMin: null },
                    domain: "passing",
                  },
                  reading: { lastReadAt: null, failingSince: null, errorCode: null },
                },
              ];
        return { status: 200, body: { items } };
      }
      case "getInstanceSetting":
      case "updateInstanceSetting": {
        if (params.section !== "test_mode")
          return failure(404, "settings.unknown_section", "No such section.");
        const setting = state.testMode;
        if (operationId === "updateInstanceSetting") {
          if (body.version !== setting.version)
            return failure(409, "settings.version_changed", "Changed meanwhile.");
          setting.value = body.value;
          setting.version += 1;
        } else if (scenario.testMode && setting.version === 0) {
          setting.value = { enabled: true, mailboxIds: [mailbox.id] };
          setting.version = 1;
        }
        return {
          status: 200,
          body: {
            setting: {
              section: "test_mode",
              scope: "instance",
              layer: "instance",
              value: setting.value,
              source: setting.version === 0 ? "default" : "instance",
              version: setting.version,
              updatedAt: setting.version === 0 ? null : clock.now(),
              updatedBy: null,
              limits: [],
            },
          },
        };
      }
      case "getSetting": {
        if (params.section !== "compliance_footer")
          return failure(404, "settings.unknown_section", "No such section.");
        const value = scenario.footer
          ? { postalAddress: "1 Test Street, Testville", optOutLine: "Reply stop to opt out." }
          : { postalAddress: "", optOutLine: "" };
        return {
          status: 200,
          body: {
            setting: {
              section: "compliance_footer",
              scope: "workspace",
              layer: scenario.footer ? "workspace" : "instance",
              value,
              source: scenario.footer ? "workspace" : "default",
              version: scenario.footer ? 1 : 0,
              updatedAt: null,
              updatedBy: null,
              limits: [],
            },
          },
        };
      }
      case "getModels": {
        const uses = { ...profile, source: "default" };
        const task = (/** @type {"triage" | "drafting"} */ name) => ({
          task: name,
          needs: ["structured"],
          uses,
          calls: 0,
          costMicros: 0,
        });
        return {
          status: 200,
          body: {
            providers: [],
            transport: { gateway: false, binding: scenario.modelRuns },
            profiles: [],
            tasks: [task("triage"), task("drafting")],
            usage: {
              period: new Date(clock.now()).toISOString().slice(0, 7),
              spentMicros: 0,
              capMicros: null,
              ratio: null,
              alert: false,
              reached: false,
            },
          },
        };
      }
      default:
        return failure(
          404,
          "route.not_in_dry_run",
          `${operationId} is not part of the round trip.`,
        );
    }
  };
}
