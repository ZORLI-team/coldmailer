// T-014: what a member may do in a workspace, worked out as the SDK's permissions.check does.
import { describe, expect, it } from "vitest";
import { resolveAccess, type AccessInput } from "./permissions.ts";

const OWNER = "a00000000000000000000001";
const EDITOR = "a00000000000000000000002";
const STRANGER = "a00000000000000000000003";

function input(overrides: Partial<AccessInput> = {}): AccessInput {
  return {
    userId: EDITOR,
    workspace: {
      _id: "b00000000000000000000001",
      createdBy: OWNER,
      permissions: { editor: ["events.read", "workspace:settings:view"] },
    },
    members: [
      { user: OWNER, role: "admin" },
      { user: EDITOR, role: "editor" },
    ],
    settings: {
      workspace: {
        permissions: { editor: ["settings.read"], viewer: ["settings.read"] },
        customPermissions: [{ key: "mailboxes.connect" }],
      },
    },
    ...overrides,
  };
}

describe("resolveAccess", () => {
  it("AC-F011-2 a member holds their role's keys from the workspace's own map first", () => {
    expect(resolveAccess(input())).toEqual({
      role: "editor",
      isOwner: false,
      permissions: ["events.read"],
    });
  });

  it("AC-F011-2 falls back to the organisation's map when the workspace has none for the role", () => {
    const access = resolveAccess(input({ workspace: { _id: "b1", createdBy: OWNER } }));
    expect(access.permissions).toEqual(["settings.read"]);
  });

  it("AC-F011-2 the workspace's creator holds every key the organisation defines, platform keys left out", () => {
    expect(resolveAccess(input({ userId: OWNER }))).toEqual({
      role: "admin",
      isOwner: true,
      permissions: ["events.read", "mailboxes.connect", "settings.read"],
    });
  });

  it("AC-F011-2 someone who is not a member holds nothing", () => {
    expect(resolveAccess(input({ userId: STRANGER }))).toEqual({
      role: null,
      isOwner: false,
      permissions: [],
    });
  });
});
