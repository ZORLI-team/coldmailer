/**
 * Serves the UI gallery on its own for development and the browser checks:
 * `pnpm --filter @ce/ui gallery`. `?theme=dark` sets the page theme, which
 * also themes overlays (they render outside the gallery's theme panels).
 */
import "../src/styles/index.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Gallery } from "../src/gallery/index.ts";
import { applyTheme, themes, type Theme } from "../src/tokens/index.ts";

const requested = new URLSearchParams(window.location.search).get("theme");
const theme = themes.find((name): name is Theme => name === requested) ?? "light";
applyTheme(theme);

const root = document.getElementById("root");
if (root) {
  createRoot(root).render(
    <StrictMode>
      <Gallery show={requested === null ? themes : [theme]} />
    </StrictMode>,
  );
}
