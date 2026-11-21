/** Email text set as a letter: one paragraph per blank-line-separated block. */
import { Letter } from "@ce/ui";

export function LetterText({ text }: { text: string }) {
  const parts = text
    .split(/\n\s*\n/)
    .map((part) => part.trim())
    .filter((part) => part !== "");
  return (
    <Letter>
      {parts.map((part, at) => (
        <p key={at}>{part}</p>
      ))}
    </Letter>
  );
}
