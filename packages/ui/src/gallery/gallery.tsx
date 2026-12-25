/**
 * The UI gallery: every @ce/ui component in its documented variants and
 * states, once per theme. The app mounts it on a route in development builds
 * only; packages/ui's own harness (gallery/ at the package root) serves it for
 * the accessibility and visual checks.
 */
import "./gallery.css";
import { TooltipProvider } from "../components/tooltip.tsx";
import { Toaster } from "../components/toaster.tsx";
import { themes, type Theme } from "../tokens/index.ts";
import { ActionsSection } from "./sections/actions.tsx";
import { ContentSection } from "./sections/content.tsx";
import { DataSection } from "./sections/data.tsx";
import { FormsSection } from "./sections/forms.tsx";
import { NavigationSection } from "./sections/navigation.tsx";
import { OverlaysSection } from "./sections/overlays.tsx";
import { PatternsSection } from "./sections/patterns.tsx";
import { StatusSection } from "./sections/status.tsx";
import { ViewsSection } from "./sections/views.tsx";

function ThemePanel({ theme }: { theme: Theme }) {
  return (
    <div data-theme={theme} className="ce-ui-gallery__panel" data-gallery-theme={theme}>
      <h2 className="ui-title">{theme === "light" ? "Light theme" : "Dark theme"}</h2>
      <ActionsSection prefix={theme} />
      <FormsSection prefix={theme} />
      <StatusSection prefix={theme} />
      <NavigationSection prefix={theme} />
      <ContentSection prefix={theme} />
      <DataSection prefix={theme} />
      <ViewsSection prefix={theme} />
      <PatternsSection prefix={theme} />
      <OverlaysSection prefix={theme} />
    </div>
  );
}

export interface GalleryProps {
  /** The themes to show, side by side on wide screens. */
  show?: readonly Theme[];
}

export function Gallery({ show = themes }: GalleryProps) {
  return (
    <TooltipProvider>
      <main className="ce-ui-gallery">
        <h1 className="ui-display">UI gallery</h1>
        <div className="ce-ui-gallery__themes">
          {show.map((theme) => (
            <ThemePanel key={theme} theme={theme} />
          ))}
        </div>
      </main>
      <Toaster label="Notifications" />
    </TooltipProvider>
  );
}
