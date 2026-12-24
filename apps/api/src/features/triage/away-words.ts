/**
 * What the words of a reply say when no model reads it (CR-185): that an
 * automatic reply is an absence notice, which pauses follow-ups for
 * OUT_OF_OFFICE_PAUSE_DAYS, and that someone may be asking to stop, so an
 * agent reads that reply first. Neither decides more than that.
 */
const AWAY =
  /\b(?:out of (?:the )?office|away from (?:the |my )?(?:office|desk)|on (?:annual |parental |maternity |paternity |sick |medical )?(?:leave|vacation|holiday|pto)|(?:annual|maternity|paternity|parental) leave|limited access to (?:my )?e-?mail|be back (?:on|in)|return(?:ing)? (?:on|to the office)|abwesen\p{L}*|außer haus|im urlaub|absent[es]? du|en cong[ée]s?|absence du bureau|fuera de la oficina|de vacaciones|fuori sede|in ferie|afwezig|op vakantie|fora do escrit[oó]rio|de f[ée]rias)(?!\p{L})/iu;

const MAY_STOP =
  /(?:unsubscri|opt(?:ed|ing)?[ -]?out|\bstop\b|\bremove\b|\bdelete (?:my|our|me|us)\b|take (?:me|us) off|(?:do not|don't|dont|never|no longer|no more|quit) (?:\p{L}+ ){0,3}?(?:e-?mail|mail|contact|messag|writ|send)|leave (?:me|us) alone|\bspam|\bgdpr\b|report you|abmelden|abbestellen|keine (?:weiteren )?(?:e-?mails|mails)|d[ée]sinscri|d[ée]sabonn|ne plus recevoir|darme de baja|no me (?:escrib|contact)|cancellami|disiscri|afmelden|uitschrijven|descadastr)/iu;

const straight = (text: string) => text.replace(/[’‘`]/g, "'");

/** Whether an automatic reply says that its sender is away. */
export const saysAway = (subject: string, text: string): boolean =>
  AWAY.test(straight(`${subject}\n${text}`));

/** Whether a reply has words that a request to stop would have. */
export const mayAskToStop = (text: string): boolean => MAY_STOP.test(straight(text));
