/** The shared mailbox contract suite, for adapters' contract tests only. */
export type { ContractCheck } from "./check.ts";
export type { ContractFailure, MailboxContractHarness, MailboxContractWorld } from "./harness.ts";
export { inboundMessage, outgoingMail, readMessage } from "./messages.ts";
export { describeMailboxContract, MAILBOX_CONTRACT_CHECKS, runContractCheck } from "./suite.ts";
