/**
 * The product's icons: Lucide 1.64.0, one icon per meaning (decision D-023).
 * The only module that imports lucide-react; everything else asks for a
 * meaning (`<Icon name="review" />`), never for a Lucide name.
 */
export { iconSize, iconStroke, iconMeanings, type IconName } from "./meanings.ts";
export { Icon, type IconProps } from "./icon.tsx";
