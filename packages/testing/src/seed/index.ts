import type { FakeBuildBase, FakeUser, FakeWorkspace } from "../buildbase/index.ts";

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

/** The demo data `pnpm dev` starts with: one founder workspace and one team workspace. */
export function seedDemo(fake: FakeBuildBase): SeededWorkspace[] {
  return [
    seedWorkspace(fake, {
      name: "Founder workspace",
      owner: { email: "founder@example.com", name: "Fran Founder" },
    }),
    seedWorkspace(fake, {
      name: "Team workspace",
      owner: { email: "admin@example.com", name: "Ada Admin" },
      members: [
        { email: "founder@example.com", role: "editor" },
        { email: "reviewer@example.com", name: "Rae Reviewer", role: "viewer" },
      ],
    }),
  ];
}
