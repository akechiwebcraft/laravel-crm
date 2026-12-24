BASE="${BASE:-https://crm.akechiwebcraft.com}"
JAR="$(dirname "$0")/live-jar.txt"
PASS=0; FAIL=0
rm -f "$JAR"
ck() { if [ "$2" = "$3" ]; then printf "  PASS  %-50s %s\n" "$1" "$3"; PASS=$((PASS+1));
       else printf "  FAIL  %-50s got=%s want=%s\n" "$1" "$3" "$2"; FAIL=$((FAIL+1)); fi; }
code() { curl -s -o /dev/null -w "%{http_code}" "$@"; }

echo "=== 1. PUBLIC PAGES (expect 200) ==="
for p in / /about /blog /contact /features /pricing /portal/login; do ck "GET $p" 200 "$(code "$BASE$p")"; done

echo "=== 2. BLOG DETAIL ==="
SLUG=$(curl -s "$BASE/blog" | grep -oE 'href="/blog/[a-z0-9-]+' | sed 's|href="||' | head -1)
if [ -n "$SLUG" ]; then ck "GET $SLUG" 200 "$(code "$BASE$SLUG")"
elif curl -s "$BASE/blog" | grep -q "No posts yet"; then echo "  INFO  /blog renders its empty state (no posts) - nothing to detail-test"
else echo "  FAIL  /blog has neither posts nor an empty state"; FAIL=$((FAIL+1)); fi

echo "=== 3. UNKNOWN PATH ==="
ck "GET /definitely-not-a-page" 404 "$(code "$BASE/definitely-not-a-page")"

echo "=== 4. GATED PAGES, ANONYMOUS (expect 307) ==="
for p in /portal/dashboard /portal/leads /portal/projects /portal/tasks /portal/calendar \
         /portal/notes /portal/notifications /portal/timesheets /portal/project-requests; do
  ck "anon $p" 307 "$(code "$BASE$p")"; done
NEXT=$(curl -s -o /dev/null -w "%{redirect_url}" "$BASE/portal/dashboard")
case "$NEXT" in *"/portal/login?next=%2Fportal%2Fdashboard") echo "  PASS  redirect preserves ?next"; PASS=$((PASS+1));;
  *) echo "  FAIL  redirect target: $NEXT"; FAIL=$((FAIL+1));; esac

echo "=== 5. AUTH API, UNAUTHENTICATED ==="
ck "GET /api/auth/session (anon, now 200)" 200 "$(code "$BASE/api/auth/session")"
curl -s "$BASE/api/auth/session" | grep -q '"data":null' && { echo "  PASS  anon session body has data:null"; PASS=$((PASS+1)); } || { echo "  FAIL  anon session body not data:null"; FAIL=$((FAIL+1)); }
ck "POST /api/auth/logout" 200 "$(code -X POST "$BASE/api/auth/logout")"
ck "login malformed body"  400 "$(code -X POST "$BASE/api/auth/login" -H 'Content-Type: application/json' --data 'not-json')"
ck "login missing fields"  422 "$(code -X POST "$BASE/api/auth/login" -H 'Content-Type: application/json' --data '{"email":"a@b.c"}')"
ck "login unknown tenant"  401 "$(code -X POST "$BASE/api/auth/login" -H 'Content-Type: application/json' --data '{"tenant":"no-such-tenant-zzz","email":"nobody@example.invalid","password":"x"}')"

echo "=== 6. DATA API, UNAUTHENTICATED ==="
for p in /api/notes /api/notifications /api/tenant/tenants; do ck "anon GET $p" 401 "$(code "$BASE$p")"; done
ck "anon GET /api/leads (POST-only)"      405 "$(code "$BASE/api/leads")"
ck "anon GET /api/timesheets (POST-only)" 405 "$(code "$BASE/api/timesheets")"

echo "=== 7. LOGIN ==="
BODY=$(curl -s -c "$JAR" -X POST "$BASE/api/auth/login" -H 'Content-Type: application/json' \
  --data "{\"tenant\":\"akechi\",\"email\":\"$TEST_EMAIL\",\"password\":\"$TEST_PASSWORD\"}")
echo "$BODY" | grep -q '"success":true' && { echo "  PASS  login succeeded"; PASS=$((PASS+1)); } || { echo "  FAIL  login: $BODY"; FAIL=$((FAIL+1)); }
echo "$BODY" | grep -q '"permissions":\["\*"\]' && { echo "  PASS  permissions == [\"*\"] (wildcard fix live)"; PASS=$((PASS+1)); } || { echo "  FAIL  permissions not [\"*\"]"; FAIL=$((FAIL+1)); }
echo "$BODY" | grep -q '"roles":\["owner"\]' && { echo "  PASS  roles == [\"owner\"]"; PASS=$((PASS+1)); } || { echo "  FAIL  roles wrong"; FAIL=$((FAIL+1)); }

echo "=== 8. COOKIE FLAGS ==="
HDRS=$(curl -s -D - -o /dev/null -X POST "$BASE/api/auth/login" -H 'Content-Type: application/json' \
  --data "{\"tenant\":\"akechi\",\"email\":\"$TEST_EMAIL\",\"password\":\"$TEST_PASSWORD\"}")
for c in rc_access rc_refresh rc_user rc_activity; do
  line=$(echo "$HDRS" | grep -i "^set-cookie: $c=")
  if echo "$line" | grep -qi "HttpOnly" && echo "$line" | grep -qi "Secure"; then
    echo "  PASS  $c is Secure+HttpOnly"; PASS=$((PASS+1))
  else echo "  FAIL  $c flags missing/absent"; FAIL=$((FAIL+1)); fi; done

echo "=== 9. SESSION + GATED PAGES, AUTHENTICATED (expect 200) ==="
ck "GET /api/auth/session" 200 "$(code -b "$JAR" "$BASE/api/auth/session")"
for p in /portal/dashboard /portal/leads /portal/projects /portal/tasks /portal/calendar \
         /portal/notes /portal/notifications /portal/timesheets /portal/project-requests; do
  ck "auth $p" 200 "$(code -b "$JAR" "$BASE$p")"; done

echo "=== 10. DATA API, AUTHENTICATED ==="
for p in /api/notes /api/notifications /api/tenant/tenants; do ck "auth GET $p" 200 "$(code -b "$JAR" "$BASE$p")"; done
ck "auth POST /api/leads (bad json)"      400 "$(code -b "$JAR" -X POST "$BASE/api/leads" -H 'Content-Type: application/json' --data 'not-json')"
ck "auth POST /api/timesheets (bad json)" 400 "$(code -b "$JAR" -X POST "$BASE/api/timesheets" -H 'Content-Type: application/json' --data 'not-json')"

echo "=== 11. TOKEN LIFECYCLE ==="
ck "POST /api/auth/heartbeat" 200 "$(code -b "$JAR" -X POST "$BASE/api/auth/heartbeat")"
ck "POST /api/auth/refresh"   200 "$(code -b "$JAR" -c "$JAR" -X POST "$BASE/api/auth/refresh")"
ck "session after refresh"    200 "$(code -b "$JAR" "$BASE/api/auth/session")"

echo "=== 12. LOGOUT INVALIDATES ==="
ck "POST /api/auth/logout"   200 "$(code -b "$JAR" -c "$JAR" -X POST "$BASE/api/auth/logout")"
ck "session after logout (200, data null)" 200 "$(code -b "$JAR" "$BASE/api/auth/session")"
curl -s -b "$JAR" "$BASE/api/auth/session" | grep -q '"data":null' && { echo "  PASS  post-logout body has data:null"; PASS=$((PASS+1)); } || { echo "  FAIL  post-logout body not data:null"; FAIL=$((FAIL+1)); }
ck "gated page after logout" 307 "$(code -b "$JAR" "$BASE/portal/dashboard")"

echo "=== 13. ROUTE ALIASES (no dead ends) ==="
for pair in "/portal:/portal/dashboard" "/admin:/portal/dashboard" "/login:/portal/login" "/signin:/portal/login" "/dashboard:/portal/dashboard"; do
  p="${pair%%:*}"; want="${pair#*:}"
  ck "$p -> 307" 307 "$(code "$BASE$p")"
  got=$(curl -s -o /dev/null -w "%{redirect_url}" "$BASE$p")
  case "$got" in *"$want") echo "  PASS  $p targets $want"; PASS=$((PASS+1));; *) echo "  FAIL  $p -> $got (want $want)"; FAIL=$((FAIL+1));; esac
done
ck "/app stays 404 by design" 404 "$(code "$BASE/app")"

echo "=== 14. TRANSPORT ==="
# Retried: a single transient fetch returns an empty header block, which
# reads identically to a genuinely absent header and produced a phantom warning.
hsts=0
for i in 1 2 3; do
  if curl -s --max-time 20 -D - -o /dev/null "$BASE/" | grep -qi "^strict-transport-security"; then hsts=1; break; fi
done
if [ "$hsts" -eq 1 ]; then echo "  PASS  HSTS present"; PASS=$((PASS+1));
else echo "  FAIL  HSTS absent after 3 attempts"; FAIL=$((FAIL+1)); fi
ck "http -> https redirect" 308 "$(code "http://crm.akechiwebcraft.com/")"

rm -f "$JAR"
echo; echo "================  PASS=$PASS  FAIL=$FAIL  ================"
