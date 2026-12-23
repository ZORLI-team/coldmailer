/**
 * A plain request to stop, read without a model (CR-164). Someone who
 * writes "unsubscribe" or "please don't email me again" must be honoured
 * when no model is set up, the spend cap is reached or the model is down.
 * The rule is narrow on purpose: a whole sentence must say it, so "stop by
 * our office" and "don't email me, call me instead" go on to the
 * classifier, which reads everything this rule does not.
 */

/** Courtesies around the request, which change nothing about it. */
const COURTESY =
  /^(?:(?:hi|hello|hey|dear)(?: \p{L}+)?|please|pls|kindly|thanks|thank you|ok|okay|no thanks|no thank you|sorry|just|can you|could you|would you)[ ,:-]+|[ ,-]+(?:please|pls|thanks|thank you|again|now|immediately|ever again|any ?more|any longer|at once)$/u;

const CHANNEL = "(?:e-?mails?|messages?|mails?|this|these|it|newsletters?)";
const LIST =
  "(?:(?:your|the|this|all|any)(?: \\p{L}+)? (?:mailing |e-?mail |contact |distribution )?(?:lists?|database|mailings?))";

/** Sentences that ask to stop wherever they stand in the reply. */
const REQUESTS: readonly RegExp[] = [
  new RegExp(`^(?:unsubscribe|remove|delete|take) (?:me|us) (?:from|off) ${LIST}$`, "u"),
  new RegExp(
    `^(?:remove|take) (?:my|our) (?:e-?mail|address|e-?mail address) (?:from|off) ${LIST}$`,
    "u",
  ),
  /^(?:do not|don't|dont|never) (?:e-?mail|contact|message|write to|write|mail) (?:me|us)$/u,
  new RegExp(
    `^(?:do not|don't|dont|never) send (?:me|us) (?:any |any more |more |such |these |your )?${CHANNEL}$`,
    "u",
  ),
  /^stop (?:e-?mailing|contacting|messaging|writing to|writing|mailing|spamming) (?:me|us)$/u,
  new RegExp(
    `^stop sending (?:me |us )?(?:any |any more |more |such |these |your )?${CHANNEL}$`,
    "u",
  ),
  /^no more e-?mails$/u,
  /^(?:i|we) (?:want|wish|would like|'d like) to (?:unsubscribe|opt out|be removed)$/u,
  /^(?:unsubscribe|opt) (?:me|us)(?: out)?$/u,
];

/** Words that ask to stop only as the whole first line: alone they say nothing else. */
const BARE = /^(?:stop|unsubscribe|opt[ -]?out|remove me|remove|stop e-?mails?|take me off)$/u;

function bare(sentence: string): string {
  let current = sentence
    .toLowerCase()
    .replace(/[’‘`]/g, "'")
    .replace(/["“”*_()]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  for (;;) {
    const next = current.replace(COURTESY, "").trim();
    if (next === current) return current;
    current = next;
  }
}

/** True when the reply's own text plainly asks for no more email. */
export function asksToStop(text: string): boolean {
  const lines = text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "");
  const first = lines.find((line) => !/^(?:hi|hello|hey|dear)\b[^.!?]{0,40}[,!]?$/iu.test(line));
  if (first !== undefined && BARE.test(bare(first.replace(/[.!]+$/u, "")))) return true;
  return lines
    .flatMap((line) => line.split(/[.!?;]+(?:\s|$)/u))
    .some((sentence) => REQUESTS.some((request) => request.test(bare(sentence))));
}
