#!/usr/bin/env bash
# Doc 10 — one-command Helm rollback + smoke verification.
#
#   ./scripts/rollback.sh                 # production, previous revision
#   ./scripts/rollback.sh staging         # staging, previous revision
#   ./scripts/rollback.sh production 12   # production, specific revision
#
# See infrastructure/kubernetes/helm/rocketcrm/ROLLBACK.md for the full
# runbook, including the migration-compatibility caveat (a rollback reverts
# the release, never the database schema).
set -euo pipefail

ENVIRONMENT="${1:-production}"
REVISION="${2:-0}"  # helm's "0" means "the immediately prior release"
RELEASE="rocketcrm"

case "$ENVIRONMENT" in
  production)
    NAMESPACE="rocketcrm"
    SMOKE_URL="${PRODUCTION_API_URL:-https://api.rocketcrm.example.com}"
    ;;
  staging)
    NAMESPACE="rocketcrm-staging"
    SMOKE_URL="${STAGING_API_URL:-https://staging-api.rocketcrm.example.com}"
    ;;
  *)
    echo "Usage: $0 [production|staging] [revision]" >&2
    exit 2
    ;;
esac

echo "== Release history (${RELEASE} / ${NAMESPACE}) =="
helm history "$RELEASE" -n "$NAMESPACE"

echo
echo "== Rolling back ${RELEASE} in ${NAMESPACE} to revision ${REVISION} =="
helm rollback "$RELEASE" "$REVISION" -n "$NAMESPACE" --wait --timeout 5m

echo
echo "== Verifying with the smoke test against ${SMOKE_URL} =="
node "$(dirname "$0")/smoke-test.mjs" --base-url "$SMOKE_URL" --timeout-seconds 120 --interval-seconds 5
