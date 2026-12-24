#!/usr/bin/env bash
# Applies the Prisma runtime patch layer to every service image that still
# carries the broken debian-openssl-1.1.x engines / root-owned node_modules.
#
# AUDIT-ONLY fast path — see infrastructure/docker/Dockerfile.prisma-runtime-patch.
# The shippable fix is the corrected services/*/Dockerfile set.
set -uo pipefail

DF=infrastructure/docker/Dockerfile.prisma-runtime-patch
PARALLEL="${PARALLEL:-3}"
FAILED=()

# help-service was rebuilt from its corrected Dockerfile; metadata- and
# tenant-service were patched while timing the layer.
SERVICES=(
  api-management-service assistant-service attendance-service audit-service
  authorization-service billing-service crm-service employee-service
  feature-flags-service identity-service knowledge-base-service leave-service
  notification-service ops-service performance-service project-service
  recruitment-service releases-service reporting-service sales-service
  search-service talentory-service task-service timesheet-service
  wbs-service workflow-service workplace-service
)

patch_one() {
  local svc="$1"
  if docker build -q -f "$DF" \
       --build-arg "BASE=rocketcrm/${svc}:latest" \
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

echo "---- verification: engine target + ownership per image ----"
for svc in "${SERVICES[@]}" help-service metadata-service tenant-service; do
  out=$(docker run --rm --entrypoint sh "rocketcrm/${svc}:latest" -c \
    'ls generated/prisma 2>/dev/null | grep -o "openssl-[0-9.]*x" | head -1; stat -c "%U" node_modules/@prisma 2>/dev/null' 2>/dev/null | tr '\n' ' ')
  echo "${svc}: ${out}"
done
