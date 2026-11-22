/**
 * The deployment screen's platform side (T-087): the checks an instance
 * admin runs one at a time after setup, and what each answers. The routes,
 * and the checks of features (AI Gateway, tracking domains, billing), are in
 * `src/http/routes/deployment/`.
 */
export { checkApiToken, checkBuildBase, checkVault, checkWebhookSecret } from "./checks.ts";
export { DEPLOYMENT_ERRORS } from "./errors.ts";
export {
  DEPLOYMENT_CHECKS,
  runCheck,
  type CheckDetails,
  type CheckResult,
  type DeploymentCheck,
} from "./result.ts";
