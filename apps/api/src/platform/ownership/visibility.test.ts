// T-016: the visibility resolver across every scope combination (AC-F013-1,
// AC-F013-4): scope, owner or not, admin or not, the private content setting,
// each kind of resource, and the workspace the resource belongs to.
import { newId } from "@ce/core/ids";
import { describe, expect, it } from "vitest";
import {
  RESOURCE_SCOPES,
  RESOURCE_TYPE_KEYS,
  RESOURCE_TYPES,
  resourceTypeOf,
} from "./resource-types.ts";
import { accessTo, visibleTo, type ScopedResource, type Viewer } from "./visibility.ts";

const ws = newId("ws");
const elsewhere = newId("ws");
const OWNER = "a".repeat(24);
const OTHER = "b".repeat(24);

function resource(
  type: string,
  scope: ScopedResource["scope"],
  workspaceId: string | null = scope === "instance" ? null : ws,
): ScopedResource {
  return {
    workspaceId,
    resourceType: type,
    resourceId: `${type}_1`,
    ownerId: scope === "instance" ? null : OWNER,
    scope,
    state: "active",
  };
}

function viewers(): { name: string; viewer: Viewer }[] {
  const list: { name: string; viewer: Viewer }[] = [];
  for (const user of [OWNER, OTHER])
    for (const isAdmin of [false, true])
      for (const adminsReadPrivateContent of [false, true])
        list.push({
          name: `${user === OWNER ? "owner" : "other"} admin=${isAdmin} setting=${adminsReadPrivateContent}`,
          viewer: { workspaceId: ws, userId: user, isAdmin, adminsReadPrivateContent },
        });
  return list;
}

/** The rule, written out once more as a table for the test to compare against. */
function expected(type: string, scope: ScopedResource["scope"], viewer: Viewer) {
  if (scope !== "personal") return "full";
  if (viewer.userId === OWNER) return "full";
  if (viewer.isAdmin && resourceTypeOf(type).privateContent)
    return viewer.adminsReadPrivateContent ? "audited" : "metadata";
  return null;
}

describe("the visibility resolver", () => {
  it("AC-F013-1 answers every scope, for every kind, viewer, role and setting", () => {
    let checked = 0;
    for (const type of RESOURCE_TYPE_KEYS)
      for (const scope of RESOURCE_SCOPES)
        for (const { name, viewer } of viewers()) {
          expect([type, scope, name, accessTo(resource(type, scope), viewer)]).toEqual([
            type,
            scope,
            name,
            expected(type, scope, viewer),
          ]);
          checked += 1;
        }
    expect(checked).toBe(RESOURCE_TYPE_KEYS.length * RESOURCE_SCOPES.length * 8);
  });

  it("AC-F013-1 personal items are seen by their owner only; shared and instance ones by everyone", () => {
    const persona = resource("persona", "personal");
    expect(
      accessTo(persona, {
        workspaceId: ws,
        userId: OWNER,
        isAdmin: false,
        adminsReadPrivateContent: false,
      }),
    ).toBe("full");
    expect(
      accessTo(persona, {
        workspaceId: ws,
        userId: OTHER,
        isAdmin: true,
        adminsReadPrivateContent: true,
      }),
    ).toBeNull();
    for (const scope of ["shared", "instance"] as const)
      expect(
        accessTo(resource("persona", scope), {
          workspaceId: ws,
          userId: OTHER,
          isAdmin: false,
          adminsReadPrivateContent: false,
        }),
      ).toBe("full");
  });

  it("AC-F013-1 a workspace's resources are never seen from another workspace; instance ones are", () => {
    const outsider: Viewer = {
      workspaceId: elsewhere,
      userId: OWNER,
      isAdmin: true,
      adminsReadPrivateContent: true,
    };
    for (const scope of ["personal", "shared"] as const)
      for (const type of RESOURCE_TYPE_KEYS)
        expect(accessTo(resource(type, scope), outsider)).toBeNull();
    expect(accessTo(resource("provider_app", "instance"), outsider)).toBe("full");
    // An instance scope on a workspace row is not trusted.
    expect(accessTo(resource("provider_app", "instance", ws), outsider)).toBeNull();
  });

  it("AC-F013-4 admins see a private mailbox's existence, never its content unless the setting allows (audited)", () => {
    const mailbox = resource("mailbox", "personal");
    const admin = (audited: boolean): Viewer => ({
      workspaceId: ws,
      userId: OTHER,
      isAdmin: true,
      adminsReadPrivateContent: audited,
    });
    expect(accessTo(mailbox, admin(false))).toBe("metadata");
    expect(accessTo(mailbox, admin(true))).toBe("audited");
    expect(accessTo(mailbox, { ...admin(true), isAdmin: false })).toBeNull();
    expect(RESOURCE_TYPES.mailbox.privateContent).toBe(true);
  });

  it("AC-F013-1 visibleTo keeps what the viewer may see, with their access", () => {
    const list = [
      resource("persona", "personal"),
      resource("mailbox", "personal"),
      resource("offer", "shared"),
    ];
    const admin: Viewer = {
      workspaceId: ws,
      userId: OTHER,
      isAdmin: true,
      adminsReadPrivateContent: false,
    };
    expect(visibleTo(list, admin).map((each) => [each.resourceType, each.access])).toEqual([
      ["mailbox", "metadata"],
      ["offer", "full"],
    ]);
  });
});
