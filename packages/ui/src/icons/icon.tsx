import type { SVGProps } from "react";
import { iconSize, iconStroke, iconMeanings, type IconName } from "./meanings.ts";

export interface IconProps extends Omit<SVGProps<SVGSVGElement>, "ref"> {
  /** The meaning, not the Lucide name. */
  name: IconName;
  /** Names the icon for assistive technology; without it the icon is decorative. */
  label?: string;
  size?: number;
}

/** One icon by meaning, 18px with a 1.75 stroke in currentColor. */
export function Icon({ name, label, size = iconSize, ...props }: IconProps) {
  const Glyph = iconMeanings[name].component;
  const a11y = label === undefined ? { "aria-hidden": true } : { role: "img", "aria-label": label };
  return <Glyph size={size} strokeWidth={iconStroke} focusable="false" {...a11y} {...props} />;
}
