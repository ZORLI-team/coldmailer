/**
 * Home's "Needs you" (CR-123, UI-3): what stops sending even when every
 * step is done, such as a signed-out mailbox or a sending domain failing its
 * checks, each with a link to fix it.
 */
import { Notice, TextLink } from "@ce/ui";
import { ht } from "./messages.ts";
import { StepAnchor } from "./step-link.tsx";
import type { Attention } from "./attention.ts";

export function NeedsYou({ items }: { items: readonly Attention[] }) {
  if (items.length === 0) return null;
  return (
    <Notice tone="caution" title={ht("attention.heading")}>
      <p className="ui-body">{ht("attention.text")}</p>
      <ul className="ce-home-attention">
        {items.map((item) => (
          <li key={item.key}>
            {item.text}{" "}
            <TextLink asChild standalone>
              <StepAnchor link={item.link}>{ht("attention.open")}</StepAnchor>
            </TextLink>
          </li>
        ))}
      </ul>
    </Notice>
  );
}
