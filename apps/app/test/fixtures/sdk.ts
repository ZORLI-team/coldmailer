/**
 * A stand-in for `@buildbase/sdk/react` in jsdom: the hooks the app uses,
 * backed by a small store a test can change, with spies on every action.
 * The real SDK is exercised against the fake BuildBase in e2e/.
 */
import { createElement, Fragment, useState, useSyncExternalStore, type ReactNode } from "react";
import { vi } from "vitest";

export interface FakeWorkspace {
  _id: string;
  name: string;
}

/** One membership, as BuildBase's `getUsers` lists it (the SDK's IWorkspaceUser). */
export interface FakeMember {
  _id: string;
  workspace: string;
  user: { _id: string; name: string; email: string } | string;
  role: string;
}

interface SdkState {
  isAuthenticated: boolean;
  isLoading: boolean;
  user: { id: string; name: string; email: string } | undefined;
  workspaces: FakeWorkspace[];
  currentWorkspace: FakeWorkspace | null;
  /** Why the list of workspaces could not be read. */
  error: string | null;
  /** The current workspace's members, for `getUsers`. */
  members: FakeMember[];
}

export const WORKSPACES: FakeWorkspace[] = [
  { _id: "aaaaaaaaaaaaaaaaaaaaaaaa", name: "Founder workspace" },
  { _id: "bbbbbbbbbbbbbbbbbbbbbbbb", name: "Team workspace" },
];

function initialState(): SdkState {
  return {
    isAuthenticated: true,
    isLoading: false,
    user: { id: "u1", name: "Fran Founder", email: "founder@example.com" },
    workspaces: WORKSPACES,
    currentWorkspace: null,
    error: null,
    members: [],
  };
}

let state = initialState();
const listeners = new Set<() => void>();

export function setSdk(change: Partial<SdkState>): void {
  state = { ...state, ...change };
  listeners.forEach((listener) => {
    listener();
  });
}

function useSdkState(): SdkState {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => state,
  );
}

export const sdkActions = {
  signIn: vi.fn(() => Promise.resolve()),
  signOut: vi.fn(() => Promise.resolve()),
  openWorkspaceSettings: vi.fn(),
  fetchWorkspaces: vi.fn(() => Promise.resolve()),
  createWorkspace: vi.fn(() => Promise.resolve()),
  /** BuildBase's own create-workspace dialog, opened from its switcher. */
  openCreateWorkspace: vi.fn(),
  setCurrentWorkspace: vi.fn((workspace: FakeWorkspace) => {
    setSdk({ currentWorkspace: workspace });
  }),
  getUsers: vi.fn((workspaceId: string) =>
    Promise.resolve(state.members.filter((member) => member.workspace === workspaceId)),
  ),
};

/** Props the app passed to the provider, last render first. */
export const providerProps: Record<string, unknown>[] = [];

export function resetSdk(): void {
  state = initialState();
  providerProps.length = 0;
  Object.values(sdkActions).forEach((action) => {
    action.mockClear();
  });
}

export const sdkModule = {
  ApiVersion: { V1: "v1" },
  SaaSOSProvider: (props: Record<string, unknown> & { children?: ReactNode }) => {
    providerProps.unshift(props);
    return createElement(Fragment, null, props.children);
  },
  useSaaSAuth: () => {
    const current = useSdkState();
    return {
      ...current,
      isRedirecting: false,
      isSessionUnverified: false,
      signIn: sdkActions.signIn,
      signOut: sdkActions.signOut,
      openWorkspaceSettings: sdkActions.openWorkspaceSettings,
    };
  },
  /**
   * BuildBase's own switcher, simplified: the app draws only the trigger; the
   * menu (switching, and creating a workspace in BuildBase's dialog) is BuildBase's.
   */
  WorkspaceSwitcher: (props: {
    trigger: (isLoading: boolean, current: FakeWorkspace | null) => ReactNode;
  }) => {
    const current = useSdkState();
    const [open, setOpen] = useState(false);
    const button = createElement(
      "button",
      {
        type: "button",
        "aria-haspopup": "menu",
        onClick: () => {
          setOpen(!open);
        },
      },
      props.trigger(false, current.currentWorkspace),
    );
    const menu = open
      ? createElement(
          "div",
          { role: "menu", "aria-label": "BuildBase workspaces" },
          ...current.workspaces.map((workspace) =>
            createElement(
              "div",
              {
                key: workspace._id,
                role: "menuitemradio",
                "aria-checked": workspace._id === current.currentWorkspace?._id,
                tabIndex: -1,
                onClick: () => {
                  sdkActions.setCurrentWorkspace(workspace);
                  setOpen(false);
                },
              },
              workspace.name,
            ),
          ),
          createElement(
            "div",
            {
              key: "create",
              role: "menuitem",
              tabIndex: -1,
              onClick: () => {
                sdkActions.openCreateWorkspace();
              },
            },
            "Create workspace",
          ),
        )
      : null;
    return createElement(Fragment, null, button, menu);
  },
  useSaaSWorkspaces: () => {
    const current = useSdkState();
    return {
      workspaces: current.workspaces,
      currentWorkspace: current.currentWorkspace,
      loading: false,
      loaded: true,
      error: current.error,
      fetchWorkspaces: sdkActions.fetchWorkspaces,
      createWorkspace: sdkActions.createWorkspace,
      setCurrentWorkspace: sdkActions.setCurrentWorkspace,
      getUsers: sdkActions.getUsers,
    };
  },
};
