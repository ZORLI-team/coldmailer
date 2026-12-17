/**
 * attributes-settings.css, loaded with Settings: Attributes' own chunk rather
 * than in the app's first stylesheet (CR-123, PERF-15).
 */
import "./attributes-settings.css";

export function useAttributesSettingsStyles(): boolean {
  return true;
}
