/**
 * Which infra profile a running instance is wired to (doc 10, blueprint §13
 * hosting policy: Azure-first, free-service fallback). Set via `DEPLOY_PROFILE`
 * — nothing branches on it at runtime, it exists purely so an operator can see
 * "this pod is on the free-tier fallback" from `/health` instead of that being
 * silently invisible until something actually breaks.
 */
import { deployEnvSchema } from '@rocketcrm/config';

export type DeployProfile = 'azure' | 'fallback' | 'local';

export function getDeployProfile(): DeployProfile {
  return deployEnvSchema.parse(process.env).DEPLOY_PROFILE;
}
