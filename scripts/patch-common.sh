#!/usr/bin/env bash
# Overlays the rebuilt @rocketcrm/common dist onto every service image plus the
# gateway. AUDIT-ONLY fast path — see infrastructure/docker/Dockerfile.common-patch.
set -uo pipefail

DF=infrastructure/docker/Dockerfile.common-patch
PARALLEL="${PARALLEL:-4}"

SERVICES=(
  api-management-service assistant-service attendance-service audit-service
  authorization-service billing-service crm-service employee-service
  feature-flags-service help-service identity-service knowledge-base-service
  leave-service metadata-service notification-service ops-service
  performance-service project-service recruitment-service releases-service
  reporting-service sales-service search-service talentory-service
  task-service tenant-service timesheet-service wbs-service workflow-service
  workplace-service gateway
)

patch_one() {
  local svc="$1"
  if docker build -q -f "$DF" --build-arg "BASE=rocketcrm/${svc}:latest" \
       -t "rocketcrm/${svc}:latest" . >/dev/null 2>&1; then
    echo "OK   ${svc}"
  else
    echo "FAIL ${svc}"
  fi
}

running=0
for svc in "${SERVICES[@]}"; do
  patch_one "$svc" &
  running=$((running + 1))
  if [ "$running" -ge "$PARALLEL" ]; then
    wait -n 2>/dev/null || true
    running=$((running - 1))
  fi
done
wait
echo "DONE"
