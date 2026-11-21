/**
 * The BuildBase workspace the app acts in. The API client reads it for every
 * request (X-Workspace-Id), and the switcher changes it.
 */
let currentWorkspaceId: string | null = null;

export const currentWorkspace = {
  id: (): string | null => currentWorkspaceId,
  set(id: string | null): boolean {
    const changed = id !== currentWorkspaceId;
    currentWorkspaceId = id;
    return changed;
  },
};

/** Up to two initials of a name or address, for avatars. */
export function initialsOf(name: string): string {
  const letters = name
    .split(/[\s@._-]+/)
    .filter((part) => part !== "")
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join("");
  return letters === "" ? "?" : letters;
}
