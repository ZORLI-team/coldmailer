/**
 * Removed tracking domains (T-085, CR-089). Removing a domain that was ever
 * active keeps its hostname for its workspace: the `tracking_hostnames`
 * entry stays with `removed_at` set and `due_at` at the end of
 * TRACKING_DOMAIN_REMOVED_KEEP_DAYS, and the Cloudflare custom hostname
 * stays too, so unsubscribe links already sent through it keep reaching
 * this Worker. The host router answers only `/u/` on such a hostname, for
 * that workspace's tokens; opens, clicks and the root redirect stay off.
 *
 * Until then no other workspace can add the hostname, and the same
 * workspace adding it again picks the kept custom hostname back up. Once
 * due, the tracking domains job (`../recheck.ts`) lets it go: it deletes
 * the custom hostname, then the entry. A domain that never became active
 * sent nothing through its hostname, so removing it forgets it at once.
 */
export {
  isKept,
  keepRemovedHostname,
  letGo,
  REMOVED_HOST_PATHS,
  servedAfterRemoval,
  type KeptHostname,
} from "./kept.ts";
