/**
 * What a verified BuildBase delivery asks of us. The body is
 * `{ id, event, timestamp, data }` (SDK 1.2, `parseWebhookEvent`). SDK 1.2
 * does not type the `data` of workspace events, so the workspace and the
 * member are read from the places BuildBase's other deliveries use
 * (`workspaceId`, `userId`) or from the objects it nests (`workspace`,
 * `targetUser`, `user`), and every value is checked with zod (CL-CODE-04).
 *
 * Handled: `workspace.created` (provision), `workspace.deleted` (archive),
 * `workspace.member_added`, `workspace.member_removed` and
 * `workspace.member_role_changed` (membership). Any other event is
 * acknowledged and ignored.
 */
import { z } from "zod";
import { buildBaseWorkspaceIdSchema } from "../buildbase/workspaces.ts";

const buildBaseIdSchema = z.string().regex(/^[0-9a-f]{24}$/);
const roleSchema = z.string().min(1);

export const deliverySchema = z.looseObject({
  /** The delivery id, the same on every retry; absent from bodies of old platform releases. */
  id: z.string().min(1).optional(),
  event: z.string().min(1),
  timestamp: z.number(),
  data: z.record(z.string(), z.unknown()),
});
export type Delivery = z.infer<typeof deliverySchema>;

export type MemberChange = "joined" | "left" | "role_changed";

export type DeliveryAction =
  | { kind: "provision"; buildBaseWorkspaceId: string }
  | { kind: "archive"; buildBaseWorkspaceId: string }
  | {
      kind: "member";
      buildBaseWorkspaceId: string;
      userId: string;
      change: MemberChange;
      role: string | null;
      previousRole: string | null;
    }
  | { kind: "ignored" };

const nested = z.looseObject({
  _id: z.unknown().optional(),
  id: z.unknown().optional(),
  workspaceId: z.unknown().optional(),
});

function firstMatch<T>(schema: z.ZodType<T>, candidates: readonly unknown[]): T | null {
  for (const candidate of candidates) {
    const parsed = schema.safeParse(candidate);
    if (parsed.success) return parsed.data;
  }
  return null;
}

function idsIn(value: unknown): unknown[] {
  const parsed = nested.safeParse(value);
  return parsed.success ? [parsed.data._id, parsed.data.workspaceId, parsed.data.id] : [];
}

function workspaceOf(data: Record<string, unknown>): string | null {
  return firstMatch(buildBaseWorkspaceIdSchema, [data["workspaceId"], ...idsIn(data["workspace"])]);
}

function userOf(data: Record<string, unknown>): string | null {
  return firstMatch(buildBaseIdSchema, [
    data["userId"],
    ...idsIn(data["targetUser"]),
    ...idsIn(data["user"]),
  ]);
}

function roleOf(...candidates: unknown[]): string | null {
  return firstMatch(roleSchema, candidates);
}

const MEMBER_EVENTS: Readonly<Record<string, MemberChange>> = {
  "workspace.member_added": "joined",
  "workspace.member_removed": "left",
  "workspace.member_role_changed": "role_changed",
};

function memberAction(
  change: MemberChange,
  workspace: string,
  data: Record<string, unknown>,
): DeliveryAction | null {
  const userId = userOf(data);
  if (userId === null) return null;
  const role = roleOf(data["newRole"], data["role"]);
  const previousRole = roleOf(data["previousRole"], data["oldRole"]);
  if (change === "joined")
    return role === null
      ? null
      : {
          kind: "member",
          buildBaseWorkspaceId: workspace,
          userId,
          change,
          role,
          previousRole: null,
        };
  if (change === "left")
    return {
      kind: "member",
      buildBaseWorkspaceId: workspace,
      userId,
      change,
      role: null,
      previousRole: previousRole ?? role,
    };
  return role === null
    ? null
    : { kind: "member", buildBaseWorkspaceId: workspace, userId, change, role, previousRole };
}

/**
 * The action a delivery asks for; null when it is an event we handle but its
 * data does not name what we need (the receiver answers 400).
 */
export function actionOf(delivery: Delivery): DeliveryAction | null {
  const { event, data } = delivery;
  const change = MEMBER_EVENTS[event];
  if (event !== "workspace.created" && event !== "workspace.deleted" && change === undefined)
    return { kind: "ignored" };
  const workspace = workspaceOf(data);
  if (workspace === null) return null;
  if (event === "workspace.created") return { kind: "provision", buildBaseWorkspaceId: workspace };
  if (event === "workspace.deleted") return { kind: "archive", buildBaseWorkspaceId: workspace };
  return change === undefined ? null : memberAction(change, workspace, data);
}
