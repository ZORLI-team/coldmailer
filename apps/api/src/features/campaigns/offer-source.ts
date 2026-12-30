/**
 * The offer layer of a reply draft from the campaign the thread belongs to
 * (CR-067): the thread's enrolment (whose first email opened it, else the
 * prospect's newest enrolment), its sequence's campaign, and the offer that
 * campaign sells at its current version with its approved answers. Defined
 * with `draftingSources.define("offer", ...)` before the workspace's first
 * offer, which still answers threads outside any campaign.
 */
import { campaigns, desc, enrollments, eq, threads } from "@ce/db";
import type { SourceAnswers, SourceRequest } from "../drafting/index.ts";
import { offerAim, offerFacts } from "../offers/index.ts";
import { activeAnswers, findOffer, versionOf } from "../offers/store.ts";
import { enrollmentCampaign } from "../sequences/index.ts";

async function enrollmentOf(request: SourceRequest) {
  const { repository } = request;
  const [thread] = await repository.select(threads, {
    where: eq(threads.id, request.threadId),
    limit: 1,
  });
  if (thread?.originMessageId != null) {
    const [opened] = await repository.select(enrollments, {
      where: eq(enrollments.firstMessageId, thread.originMessageId),
      limit: 1,
    });
    if (opened !== undefined) return opened;
  }
  const [newest] = await repository.select(enrollments, {
    where: eq(enrollments.address, request.prospectAddress),
    orderBy: [desc(enrollments.id)],
    limit: 1,
  });
  return newest ?? null;
}

export async function campaignOfferSource(
  request: SourceRequest,
): Promise<SourceAnswers["offer"] | null> {
  const enrollment = await enrollmentOf(request);
  if (enrollment === null) return null;
  const { repository } = request;
  const [campaign] = await repository.select(campaigns, enrollmentCampaign(enrollment));
  if (campaign?.offerId == null) return null;
  const offer = await findOffer(repository, campaign.offerId);
  if (offer === null) return null;
  const [content, answers] = await Promise.all([
    versionOf(repository, offer.id, offer.version),
    activeAnswers(repository, offer.id),
  ]);
  if (content === null) return null;
  return {
    name: content.name,
    productUrl: content.productUrl,
    pricingPublished: content.pricingPublished,
    aim: await offerAim(repository, content),
    facts: offerFacts(content, answers),
  };
}
