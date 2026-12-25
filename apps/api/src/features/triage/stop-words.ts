/**
 * A plain request to stop, read without a model (CR-164). Someone who
 * writes "unsubscribe" or "please don't email me again" must be honoured
 * when no model is set up, the spend cap is reached or the model is down.
 * The rule is narrow on purpose: a whole sentence must say it, so "stop by
 * our office" and "don't email me, call me instead" go on to whoever
 * reads replies. Plain requests in the languages of `ELSEWHERE` count too
 * (CR-186); any other wording waits for a reader, with emails held.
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

const POLITE =
  "(?:(?:bitte|s'il vous pla[iî]t|svp|merci de|por favor|per favore|per cortesia|alstublieft|graag)[ ,]+)?";
const POLITE_AFTER =
  "(?:[ ,]+(?:bitte|mehr|s'il vous pla[iî]t|svp|merci|por favor|gracias|per favore|grazie|alstublieft|obrigad[oa]))*";

/** The same requests in German, French, Spanish, Italian, Dutch and Portuguese, each a whole sentence. */
const ELSEWHERE: readonly RegExp[] = [
  // German
  "(?:(?:schicken|senden|schreiben) sie (?:mir|uns) )?keine (?:weiteren )?(?:e-?mails?|mails?|nachrichten)(?: mehr)?(?: (?:schicken|senden))?",
  "(?:nehmen|streichen|entfernen|l[öo]schen) sie (?:mich|uns) (?:aus|von) (?:ihrer|ihrem|der|dem) (?:mailing-?|e-?mail-?)?(?:liste|verteiler)",
  "(?:mich |uns )?(?:abmelden|austragen)",
  // French
  "ne (?:m'|nous )(?:[ée]crivez|contactez|envoyez) plus(?: (?:d'e-?mails?|de (?:mails?|messages?)))?",
  "(?:me |nous )?(?:d[ée]sinscrire|d[ée]sabonner)",
  "(?:d[ée]sinscrivez|d[ée]sabonnez|retirez)-(?:moi|nous)(?: de (?:votre|la) liste)?",
  // Spanish
  "no (?:me|nos) (?:escriban?|contacten?|env[ií]en?)(?: m[áa]s)?(?: (?:correos?|e-?mails?|mensajes?))?",
  "(?:quiero )?dar(?:me|nos) de baja",
  "(?:den|d[ée])(?:me|nos) de baja",
  // Italian
  "non (?:mi|ci) (?:scriva|scrivete|contatti|contattate|mandi|mandate)(?: pi[ùu])?(?: (?:e-?mail|messaggi))?",
  "(?:cancellatemi|cancellami|mi cancelli|disiscrivetemi)(?: dalla (?:vostra |sua )?(?:mailing )?list[ae]?)?",
  // Dutch
  "(?:stuur|mail) (?:mij|me|ons) (?:geen (?:e-?mails?|mails?|berichten)|niet)(?: meer)?",
  "(?:mij |me |ons )?(?:afmelden|uitschrijven)",
  // Portuguese
  "n[ãa]o (?:me|nos) (?:escrevam?|contactem?|contatem?|enviem?)(?: mais)?(?: (?:e-?mails?|mensagens))?",
  "(?:removam?|retirem?)-?(?: )?(?:me|nos) da (?:sua |vossa )?lista",
].map((words) => new RegExp(`^${POLITE}(?:${words})${POLITE_AFTER}$`, "u"));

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
    .some((sentence) => {
      const words = bare(sentence);
      return [...REQUESTS, ...ELSEWHERE].some((request) => request.test(words));
    });
}
