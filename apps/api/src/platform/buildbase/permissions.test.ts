// T-014, CR-116: what a member may do in a workspace, as BuildBase resolves it
// (`workspace.permissions` in the SDK; the fake resolves with the SDK's own
// resolver), with BuildBase's platform keys left out.
import { createFakeBuildBase } from "@ce/testing/buildbase";
import { describe, expect, it } from "vitest";
import { createBuildBaseHttp } from "./http.ts";
import { memberAccess, NO_ACCESS } from "./permissions.ts";

function organisation(options: { workspaceMap: boolean }) {
  const fake = createFakeBuildBase({ baseUrl: "https://buildbase.test" });
  const http = createBuildBaseHttp(
    { serverUrl: fake.baseUrl, orgId: fake.config.orgId, clientId: fake.config.clientId },
    fake.fetch,
  );
  const owner = fake.addUser({ email: "owner@example.com" });
  const editor = fake.addUser({ email: "editor@example.com" });
  const stranger = fake.addUser({ email: "stranger@example.com" });
  const workspace = fake.addWorkspace({
    name: "Acme",
    createdBy: owner._id,
    ...(options.workspaceMap
      ? { permissions: { editor: ["events.read", "workspace:settings:view"] } }
      : {}),
  });
  fake.addMember(workspace._id, owner._id, "admin");
  fake.addMember(workspace._id, editor._id, "editor");
  fake.setOrgPermissions({ editor: ["settings.read"], viewer: ["settings.read"] });
  // A key the console defines that no role map names yet.
  fake.addWorkspace({
    name: "Elsewhere",
    createdBy: owner._id,
    permissions: { viewer: ["mailboxes.connect"] },
  });
  const accessOf = async (userId: string) =>
    memberAccess(await http.permissions(fake.signIn(userId), workspace._id));
  return { owner, editor, stranger, accessOf };
}

describe("what a member may do", () => {
  it("AC-F011-2 a member holds their role's keys from the workspace's own map first", async () => {
    const { editor, accessOf } = organisation({ workspaceMap: true });
    expect(await accessOf(editor._id)).toEqual({
      role: "editor",
      isOwner: false,
      permissions: ["events.read"],
    });
  });

  it("AC-F011-2 falls back to the organisation's map when the workspace has none for the role", async () => {
    const { editor, accessOf } = organisation({ workspaceMap: false });
    expect((await accessOf(editor._id)).permissions).toEqual(["settings.read"]);
  });

  it("AC-F011-2 the workspace's creator holds every key the organisation defines, platform keys left out", async () => {
    const { owner, accessOf } = organisation({ workspaceMap: true });
    expect(await accessOf(owner._id)).toEqual({
      role: "admin",
      isOwner: true,
      permissions: ["events.read", "mailboxes.connect", "settings.read"],
    });
  });

  it("AC-F011-2 someone who is not a member holds nothing", async () => {
    const { stranger, accessOf } = organisation({ workspaceMap: true });
    expect(await accessOf(stranger._id)).toEqual({
      role: null,
      isOwner: false,
      permissions: [],
    });
    expect(memberAccess(null)).toBe(NO_ACCESS);
  });
});
