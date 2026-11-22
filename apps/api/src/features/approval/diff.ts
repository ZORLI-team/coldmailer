/**
 * The edited-versus-drafted difference (AC-F030-3): the words the person
 * kept, added and removed between the model's newest version and the
 * version sent, as runs of whitespace-separated tokens (whitespace kept with
 * the word before it). A longest-common-subsequence over tokens: bodies are
 * at most DRAFT_BODY_MAX_CHARACTERS, so the table stays small.
 */
import type { DraftDiffPart } from "@ce/db";

function tokens(text: string): string[] {
  return text.match(/\s*\S+\s*/g) ?? (text.length > 0 ? [text] : []);
}

function push(parts: DraftDiffPart[], op: DraftDiffPart["op"], text: string): void {
  const last = parts.at(-1);
  if (last?.op === op) last.text += text;
  else parts.push({ op, text });
}

/** The runs that turn `drafted` into `sent`; one `same` run when nothing changed. */
export function wordDiff(drafted: string, sent: string): DraftDiffPart[] {
  const a = tokens(drafted);
  const b = tokens(sent);
  const width = b.length + 1;
  // lengths[i * width + j]: the common tokens of a[i..] and b[j..].
  const lengths = new Uint32Array((a.length + 1) * width);
  for (let i = a.length - 1; i >= 0; i -= 1)
    for (let j = b.length - 1; j >= 0; j -= 1)
      lengths[i * width + j] =
        a[i]?.trim() === b[j]?.trim()
          ? (lengths[(i + 1) * width + j + 1] ?? 0) + 1
          : Math.max(lengths[(i + 1) * width + j] ?? 0, lengths[i * width + j + 1] ?? 0);
  const parts: DraftDiffPart[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length || j < b.length) {
    const left = a[i];
    const right = b[j];
    if (left !== undefined && right !== undefined && left.trim() === right.trim()) {
      push(parts, "same", right);
      i += 1;
      j += 1;
    } else if (
      left !== undefined &&
      (right === undefined ||
        (lengths[(i + 1) * width + j] ?? 0) >= (lengths[i * width + j + 1] ?? 0))
    ) {
      push(parts, "removed", left);
      i += 1;
    } else {
      push(parts, "added", right ?? "");
      j += 1;
    }
  }
  return parts;
}

/** True when the difference changes any word. */
export function isEdited(parts: readonly DraftDiffPart[]): boolean {
  return parts.some((part) => part.op !== "same");
}
