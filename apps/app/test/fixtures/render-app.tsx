/** Renders the whole app at a path, as a browser would open it. */
import { render } from "@testing-library/react";
import { App } from "../../src/app.tsx";

export function renderAppAt(path: string) {
  window.history.replaceState(null, "", path);
  return render(<App />);
}

export function currentPath(): string {
  return `${window.location.pathname}${window.location.search}`;
}
