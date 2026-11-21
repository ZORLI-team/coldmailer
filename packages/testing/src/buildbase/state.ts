import type { Clock } from "../clock/index.ts";

/** A person as BuildBase's profile answers it (a subset of the SDK's IUser). */
export interface FakeUser {
  _id: string;
  name: string;
  email: string;
  role: string;
  createdAt: string;
  updatedAt: string;
}

/** A workspace as BuildBase answers it (a subset of the SDK's IWorkspace). */
export interface FakeWorkspace {
  _id: string;
  workspaceId: string;
  name: string;
  createdBy: string;
  roles: string[];
  features: Record<string, boolean>;
  /** Role to permission keys. Keys that do not start with `workspace:` are the app's custom permissions. */
  permissions: Record<string, string[]>;
  createdAt: string;
  updatedAt: string;
}

/** One membership, as `GET workspaces/:id/users` lists it (the SDK's IWorkspaceUser). */
export interface FakeMember {
  _id: string;
  workspace: string;
  user: FakeUser;
  role: string;
}

export interface FakeSession {
  sessionId: string;
  kind: "user" | "service";
  /** The signed-in person; absent for a service session. */
  userId?: string;
  createdAt: number;
  /** Absent for a user session, which lives until signed out or revoked. */
  expiresAt?: number;
  revoked: boolean;
}

export interface FakeSignInCode {
  code: string;
  userId: string;
  used: boolean;
}

export interface FakeSignInRequest {
  id: string;
  successUrl: string;
  errorUrl: string;
  state?: string;
}

export interface FakeCreditAccount {
  available: number;
  held: number;
  totalGranted: number;
  totalConsumed: number;
  totalExpired: number;
  totalRefunded: number;
}

export type FakeHoldStatus = "held" | "settled" | "released" | "expired";

export interface FakeCreditHold {
  _id: string;
  workspaceId: string;
  amount: number;
  status: FakeHoldStatus;
  expiresAt: number;
  idempotencyKey?: string;
  description?: string;
  settledAmount?: number;
  createdAt: number;
}

/** What a workspace's plan entitles it to (a subset of the SDK's IPlanEntitlement). */
export interface FakePlan {
  /** Null for a workspace with no subscription. */
  planSlug: string | null;
  features: Record<string, boolean>;
  /** Limit slug to ceiling; `-1` is unlimited; a slug left out allows nothing. */
  limits: Record<string, number>;
}

/** One resource held against a limit (the SDK's ILimitClaim). */
export interface FakeLimitClaim {
  id: string;
  workspaceId: string;
  slug: string;
  resourceId: string;
  status: "active" | "released";
  claimedAt: string;
  releasedAt?: string;
}

/** A notification the app asked BuildBase to send. */
export interface SentNotification {
  workspaceId: string;
  event: string;
  userId?: string;
  data?: Record<string, unknown>;
  recipients: string[];
  at: number;
}

/** A record of a BuildBase Collection (a subset of the SDK's CollectionRecord). */
export interface FakeCollectionRecord {
  _id: string;
  recordId: string;
  collectionId: string;
  versionId: string;
  archived: boolean;
  data: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

/** One request the fake answered, for tests that count calls. */
export interface RecordedRequest {
  method: string;
  path: string;
  sessionId?: string;
  /** True when the request carried the org API token as its Bearer. */
  orgToken?: true;
  at: number;
}

/** Everything the fake BuildBase knows, in memory. Tests may read it directly. */
export interface FakeBuildBaseState {
  users: Map<string, FakeUser>;
  workspaces: Map<string, FakeWorkspace>;
  members: FakeMember[];
  sessions: Map<string, FakeSession>;
  codes: Map<string, FakeSignInCode>;
  signInRequests: Map<string, FakeSignInRequest>;
  credits: Map<string, FakeCreditAccount>;
  holds: Map<string, FakeCreditHold>;
  plans: Map<string, FakePlan>;
  /**
   * The organisation's role map (`settings.workspace.permissions`): role to
   * permission keys, used where a workspace has no map of its own for a role.
   */
  orgPermissions: Record<string, string[]>;
  claims: FakeLimitClaim[];
  notifications: SentNotification[];
  collections: Map<string, FakeCollectionRecord[]>;
  requests: RecordedRequest[];
}

export function emptyState(): FakeBuildBaseState {
  return {
    users: new Map(),
    workspaces: new Map(),
    members: [],
    sessions: new Map(),
    codes: new Map(),
    signInRequests: new Map(),
    credits: new Map(),
    holds: new Map(),
    plans: new Map(),
    orgPermissions: {},
    claims: [],
    notifications: [],
    collections: new Map(),
    requests: [],
  };
}

const ID_HEX_LENGTH = 24;

/**
 * Deterministic ids: 24 hex characters like BuildBase's own ids, numbered in
 * order of creation, so a test reads the same ids on every run.
 */
export function idSequence(prefix = ""): () => string {
  let next = 0;
  return () => {
    next += 1;
    return `${prefix}${next.toString(16).padStart(ID_HEX_LENGTH - prefix.length, "0")}`;
  };
}

export function isoAt(clock: Clock): string {
  return new Date(clock.now()).toISOString();
}

/** The members of a workspace. */
export function membersOf(state: FakeBuildBaseState, workspaceId: string): FakeMember[] {
  return state.members.filter((member) => member.workspace === workspaceId);
}

export function memberRole(
  state: FakeBuildBaseState,
  workspaceId: string,
  userId: string,
): string | undefined {
  return membersOf(state, workspaceId).find((member) => member.user._id === userId)?.role;
}
