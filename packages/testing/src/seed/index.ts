import type { FakeBuildBase, FakeUser, FakeWorkspace } from "../buildbase/index.ts";
import { stockDemoLibrary } from "./demo/library-templates.ts";

export interface SeedMember {
  email: string;
  name?: string;
  /** A BuildBase role: admin, editor or viewer. */
  role: string;
}

export interface SeedWorkspaceInput {
  name: string;
  /** Becomes the workspace's creator and an admin. */
  owner: { email: string; name?: string };
  members?: SeedMember[];
  /** Role to custom permission keys, as the console would grant them. */
  permissions?: Record<string, string[]>;
}

export interface SeededWorkspace {
  workspace: FakeWorkspace;
  owner: FakeUser;
  /** Every member, the owner first, by email. */
  members: Map<string, FakeUser>;
}

/**
 * Creates a workspace in the fake BuildBase with its owner and members. A
 * person who already exists (same email) is reused, so several workspaces
 * can share members.
 */
export function seedWorkspace(fake: FakeBuildBase, input: SeedWorkspaceInput): SeededWorkspace {
  const owner = findOrAddUser(fake, input.owner);
  const workspace = fake.addWorkspace({
    name: input.name,
    createdBy: owner._id,
    ...(input.permissions === undefined ? {} : { permissions: input.permissions }),
  });
  fake.addMember(workspace._id, owner._id, "admin");
  const members = new Map<string, FakeUser>([[owner.email, owner]]);
  for (const member of input.members ?? []) {
    const user = findOrAddUser(fake, member);
    fake.addMember(workspace._id, user._id, member.role);
    members.set(user.email, user);
  }
  return { workspace, owner, members };
}

/** A person in the fake BuildBase, created if no one has this email yet. */
export function findOrAddUser(
  fake: FakeBuildBase,
  input: { email: string; name?: string },
): FakeUser {
  const existing = [...fake.state.users.values()].find((user) => user.email === input.email);
  return existing ?? fake.addUser(input);
}

const MEMBER_KEYS = [
  "campaigns.launch",
  "drafts.approve",
  "mailboxes.connect",
  "mailboxes.send_shared",
  "offers.update",
  "resources.read",
  "resources.share",
  "settings.read",
  "threads.label",
  "threads.read_shared",
];
const REVIEWER_KEYS = [
  "drafts.approve",
  "drafts.approve_shared",
  "resources.read",
  "settings.read",
  "threads.read_shared",
];

/**
 * The roles of docs/permissions.md ("Keys the API checks"), as a person
 * grants them in the BuildBase console: `admin`, `member` and `reviewer`, and
 * BuildBase's defaults `editor` and `viewer` granted as Member and Reviewer.
 * A test fails when the doc and this map disagree.
 */
export const DEMO_ROLE_PERMISSIONS: Record<string, string[]> = {
  admin: [
    "campaigns.launch",
    "data.export",
    "dead_letters.replay",
    "drafts.approve",
    "drafts.approve_shared",
    "events.read",
    "mailboxes.connect",
    "mailboxes.send_shared",
    "offers.update",
    "ownership.manage",
    "resources.read",
    "resources.share",
    "settings.read",
    "settings.update",
    "threads.label",
    "threads.read_shared",
  ],
  member: MEMBER_KEYS,
  reviewer: REVIEWER_KEYS,
  editor: MEMBER_KEYS,
  viewer: REVIEWER_KEYS,
};

/**
 * The demo data `pnpm dev` starts with: one founder workspace and one team
 * workspace, each granting the documented roles (DEMO_ROLE_PERMISSIONS),
 * and the shared template library's demo templates (T-079), stocked after
 * the workspaces so their ids stay the same.
 */
export function seedDemo(fake: FakeBuildBase): SeededWorkspace[] {
  const seeded = [
    seedWorkspace(fake, {
      name: "Founder workspace",
      owner: { email: "founder@example.com", name: "Fran Founder" },
      permissions: DEMO_ROLE_PERMISSIONS,
    }),
    seedWorkspace(fake, {
      name: "Team workspace",
      owner: { email: "admin@example.com", name: "Ada Admin" },
      permissions: DEMO_ROLE_PERMISSIONS,
      members: [
        { email: "founder@example.com", role: "editor" },
        { email: "reviewer@example.com", name: "Rae Reviewer", role: "viewer" },
      ],
    }),
  ];
  stockDemoLibrary(fake);
  return seeded;
}
