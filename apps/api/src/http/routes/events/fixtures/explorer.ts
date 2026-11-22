/**
 * The event explorer's Workers test harness: a permission guard that records
 * what it checked, a caller resolver reading the workspace from a test header,
 * and an inbound event chain to explore.
 */
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import { newId, type Id } from "@ce/core/ids";
import { env } from "cloudflare:workers";
import { afterAll, beforeAll } from "vitest";
import { migrate } from "../../../../events/fixtures/database.ts";
import { deliver } from "../../../../events/fixtures/messages.ts";
import { orderPlaced } from "../../../../events/fixtures/runtime.ts";
import { createHandlerRegistry } from "../../../../events/registry.ts";
import { observedRuntime } from "../../../../observability/fixtures/runtime.ts";
import { API_ORIGIN, CONFIGURED, testApp } from "../../../fixtures/http.ts";
import { setPermissionGuard, type Permission, type PermissionGuard } from "../../../registry.ts";
import { setCallerResolver, type CallerResolver } from "../caller.ts";
import type { EventRecord, HandlerRun } from "../schemas.ts";

const WORKSPACE_HEADER = "X-Test-Workspace";
export const USER = "usr_01JC7Z8V5Q3W2E1R0T9Y8U7I6O";
export const checked: Permission[] = [];
export const previous: { guard?: PermissionGuard; resolver?: CallerResolver } = {};

/** Installs the test guard and caller resolver for the file, and migrates local D1. */
export function useExplorer(): void {
  beforeAll(async () => {
    await migrate(env.DB);
    previous.guard = setPermissionGuard((_c, permission) => {
      checked.push(permission);
      return Promise.resolve();
    });
    previous.resolver = setCallerResolver((c) => {
      const workspaceId = c.req.header(WORKSPACE_HEADER) as Id<"ws"> | undefined;
      if (workspaceId === undefined) return Promise.reject(new AppError(CORE_ERRORS.signedOut));
      return Promise.resolve({ workspaceId, userId: USER });
    });
  });
  afterAll(() => {
    if (previous.guard !== undefined) setPermissionGuard(previous.guard);
    if (previous.resolver !== undefined) setCallerResolver(previous.resolver);
  });
}

const { app } = testApp();
const bindings = { ...env, ...CONFIGURED };

/** A request as a caller of `workspaceId` (null: nobody signed in). */
export function call(path: string, workspaceId: string | null, init: RequestInit = {}) {
  const headers = new Headers(init.headers);
  if (workspaceId !== null) headers.set(WORKSPACE_HEADER, workspaceId);
  return app.request(`${API_ORIGIN}${path}`, { ...init, headers }, bindings);
}

export interface Page<Item> {
  items: Item[];
  nextCursor: string | null;
}
export interface Detail {
  event: EventRecord;
  handlers: HandlerRun[];
  followUps: EventRecord[];
}

/**
 * One inbound event in a fresh workspace: a handler that forwards it (one
 * follow-up event) and one that fails with poison (a dead letter).
 */
export async function inboundChain() {
  const handlers = createHandlerRegistry()
    .on("test_order.placed", {
      name: "test.forwarder",
      handle(event, context) {
        context.emit(
          context.followUp("test_order.rejected", {
            subject: event.id,
            payload: { orderId: event.payload["orderId"], reason: "forwarded" },
          }),
        );
      },
    })
    .on("test_order.placed", {
      name: "test.poisoned",
      handle() {
        throw new AppError(CORE_ERRORS.malformedMessage);
      },
    });
  const test = observedRuntime(handlers);
  const workspaceId = newId("ws");
  const correlationId = newId("cor");
  const inbound = orderPlaced(workspaceId, correlationId);
  await test.runtime.db.forWorkspace(workspaceId).unitOfWork().emit(inbound).commit();
  test.clock.advance(1_000);
  await deliver(test.runtime, inbound);
  return { test, workspaceId, correlationId, inbound };
}
