/**
 * One deployment section (T-087; redesign T-095, CR-114, board Deployment):
 * a card whose head holds the title and the section's Test button, with the
 * last result (its chip and what it found) under the title; then what it is,
 * what is saved now and how to change it. The section a fresh sign-in came
 * back to says so (CR-117).
 */
import type { ReactNode } from "react";
import { ReauthNotice } from "./reauth-return.tsx";

export interface SectionProps {
  id: string;
  title: string;
  text: string;
  /** The section's Test button and last result (check-line.tsx). */
  check: ReactNode;
  /** The section a fresh sign-in came back to, if any. */
  back?: string | null;
  children: ReactNode;
}

export function Section({ id, title, text, check, back = null, children }: SectionProps) {
  return (
    <section
      className="ce-app-settings ce-deployment__section"
      aria-labelledby={id}
      data-section={id}
    >
      <div className="ce-deployment__head">
        <h2 id={id} className="ui-heading">
          {title}
        </h2>
        {check}
      </div>
      <div className="ce-deployment__body">
        {back === id ? <ReauthNotice /> : null}
        <p className="ui-body ce-deployment__text">{text}</p>
        {children}
      </div>
    </section>
  );
}
