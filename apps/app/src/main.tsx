import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./app.tsx";
import { reloadOnMissingFiles } from "./lib/reload-once.ts";
import "./styles/index.css";

reloadOnMissingFiles(import.meta.url);

const root = document.getElementById("root");
if (root !== null)
  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
